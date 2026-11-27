"""Local upload to trained PUSHUP kinematic8 video-level model. Not XGBoost."""
import json, math, os, tempfile
from pathlib import Path
from threading import BoundedSemaphore
import numpy as np
from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from server.research_pushup_features import FEATURE_NAMES, enhanced_features
from server.research_knee_support import knee_support_evidence
from server.research_hip_alignment import hip_alignment_evidence
from server.research_hip_high import hip_high_evidence
from server.research_elbow_flare import elbow_flare_evidence
from server.research_side_elbow_projection import side_elbow_projection_evidence
from server.research_elbow_tuck import elbow_tuck_evidence
from server.research_lower_body_only import lower_body_only_evidence
from server.research_arm_asymmetry import arm_asymmetry_evidence
from server.research_head_alignment import head_alignment_evidence
from server.research_shallow_depth import shallow_depth_evidence
from server.pushup_feedback import assemble_feedback, HIP_CODE, HIP_HIGH_CODE

router=APIRouter(prefix="/internal/studio/pushup")
MODEL=Path(__file__).resolve().parents[2]/"models"/"PUSHUP"/"kinematic8-candidate.json"
POSE_WEIGHTS=Path(os.environ.get("MOTIONBOOK_POSE_MODEL", str(Path(__file__).resolve().parents[3]/"yolo26n-pose.pt"))).expanduser().resolve()
MODEL_NAME="YOLO26n + kinematic8"
MODEL_VERSION="kinematic8-20261121"
BUSY=BoundedSemaphore(1)
NAMES=["elbow_p10","arm_below_100_fraction","body_sag_abs_median",
       "line_p10","hip_p10","elbow_asym_median","relative_cycle_count","pose_coverage"]
def load_model():
    try:
        d=json.loads(MODEL.read_text(encoding="utf-8"))
        if (d["type"]!="balanced_l2_logistic" or d["featureNames"]!=NAMES
            or d["labelLevel"]!="video" or d["trainingVideos"]!=109):
            raise ValueError("invalid model schema")
        for name in ("median","mean","scale","weights"):
            if len(d[name])!=8 or any(not math.isfinite(float(x)) for x in d[name]):
                raise ValueError("invalid model parameters")
        if min(d["scale"])<=0 or any(n not in FEATURE_NAMES and n != "pose_coverage" for n in NAMES):
            raise ValueError("invalid feature schema")
        return d
    except (OSError,ValueError,KeyError,TypeError):
        raise HTTPException(503,"PUSHUP_MODEL_NOT_REGISTERED_OR_INVALID")
@router.get("/model-status")
def status():
    try:
        model = load_model()
    except HTTPException as e:
        return {"ready":False,"exerciseId":"PUSHUP","modelName":MODEL_NAME,
                "modelVersion":MODEL_VERSION,"trainingVideos":None,
                "error":e.detail,"researchOnly":True}
    if not POSE_WEIGHTS.is_file():
        return {"ready":False,"exerciseId":"PUSHUP","modelName":MODEL_NAME,
                "modelVersion":MODEL_VERSION,"trainingVideos":model["trainingVideos"],
                "error":"POSE_MODEL_WEIGHTS_MISSING","researchOnly":True}
    return {"ready":True,"exerciseId":"PUSHUP","modelName":MODEL_NAME,
            "modelVersion":MODEL_VERSION,"trainingVideos":model["trainingVideos"],
            "researchOnly":True}
def classify(pose,d):
    values=enhanced_features(pose)
    raw=np.array([float(pose["coverage"]) if n == "pose_coverage"
                  else values[FEATURE_NAMES.index(n)] for n in NAMES],float)
    x=np.clip((np.where(np.isfinite(raw),raw,d["median"])-d["mean"])/d["scale"],-6,6)
    score=float(x@np.array(d["weights"])+d["intercept"])
    probability=1/(1+math.exp(-max(-80,min(80,score))))
    def metric(name):
        number = float(values[FEATURE_NAMES.index(name)])
        return round(number, 4) if math.isfinite(number) else None
    return {"predictedLabel":"ERROR" if probability>=d["predictionThreshold"] else "NORMAL",
            "errorProbability":round(probability,4),"confidenceIsCalibrated":False,
            "poseCoverage":float(pose["coverage"]),
            "modelMetrics": {
                "elbowP10Degrees": metric("elbow_p10"),
                "hipP10Degrees": metric("hip_p10"),
                "armBelow100Fraction": metric("arm_below_100_fraction"),
                "relativeCycleCountPerSecond": metric("relative_cycle_count"),
                "bodySagAbsMedian": metric("body_sag_abs_median"),
                "elbowAsymmetryMedianDegrees": metric("elbow_asym_median"),
                "poseCoverage": round(float(pose["coverage"]), 4),
                "videoDurationSeconds": round(float(pose["videoDurationSeconds"]), 2),
                "sampledFrames": int(pose["sampledFrames"]),
                "validFrames": int(pose["validFrames"]),
            }}
def process(video,work,d):
    import cv2
    from analyze_pose import analyze
    capture=cv2.VideoCapture(str(video))
    try:
        if not capture.isOpened():raise ValueError("VIDEO_UNREADABLE")
        fps=capture.get(cv2.CAP_PROP_FPS);frames=capture.get(cv2.CAP_PROP_FRAME_COUNT)
        if fps<=0 or frames<=0 or frames/fps>60:raise ValueError("VIDEO_DURATION_UNSUPPORTED")
    finally:capture.release()
    out=work/"pose.json"
    analyze(video,out,sample_fps=10)
    pose = json.loads(out.read_text(encoding="utf8"))
    knee = knee_support_evidence(pose)
    hip = hip_alignment_evidence(pose)
    depth = shallow_depth_evidence(pose)
    high = hip_high_evidence(pose)
    flare = elbow_flare_evidence(pose)
    side_projection = (side_elbow_projection_evidence(pose)
                       if flare.get("assessmentStatus") == "UNASSESSABLE" else None)
    tuck = elbow_tuck_evidence(pose)
    lower = lower_body_only_evidence(pose)
    asymmetric = arm_asymmetry_evidence(pose)
    head = head_alignment_evidence(pose)
    model_result = assemble_feedback(
        classify(pose, d), knee, hip, depth, high, flare,
        tuck, lower, asymmetric, head
    )
    # Diagnostic only: side-view projection is not a validated flare verdict.
    if side_projection is not None:
        model_result["postureChecks"]["sideElbowProjection"] = side_projection
    # Keep a small trace for the existing user-toggle visual aid only.
    if any(item["code"] in (HIP_CODE, HIP_HIGH_CODE) for item in model_result["coachingItems"]):
        model_result["poseTrace"] = [
            {"time": round(float(sample["time"]), 3),
             "sides": [
                 [sample["keypoints"][i] for i in indices]
                 for indices in ((5, 11, 15), (6, 12, 16))
             ]}
            for sample in pose["samples"][::3]
            if isinstance(sample.get("keypoints"), list)
            and len(sample["keypoints"]) == 17
        ]
    return model_result
@router.post("/analyze")
async def analyze_upload(request:Request):
    d=load_model()
    if not BUSY.acquire(blocking=False):raise HTTPException(503,"ANALYSIS_BUSY")
    try:
        kind=request.headers.get("content-type","").split(";")[0].lower()
        types={"video/mp4":".mp4","video/webm":".webm","video/quicktime":".mov"}
        if kind not in types:raise HTTPException(415,"UNSUPPORTED_VIDEO_TYPE")
        with tempfile.TemporaryDirectory(prefix="motionbook-pushup-") as tmp:
            work=Path(tmp);video=work/("upload"+types[kind]);size=0
            with video.open("wb") as fh:
                async for chunk in request.stream():
                    size+=len(chunk)
                    if size>200*1024*1024:raise HTTPException(413,"VIDEO_TOO_LARGE")
                    fh.write(chunk)
            if size==0:raise HTTPException(422,"EMPTY_VIDEO")
            if not POSE_WEIGHTS.is_file(): raise HTTPException(503,"POSE_MODEL_WEIGHTS_MISSING")
            try:result=await run_in_threadpool(process,video,work,d)
            except ValueError as e:raise HTTPException(422,str(e).split(":")[0]) from e
            except Exception as e:raise HTTPException(500,"PUSHUP_ANALYSIS_FAILED") from e
            return {"status":"COMPLETED","modelName":MODEL_NAME,
                    "researchOnly":True,"labelLevel":"video",
                    "warning":"Exploratory model: no repetition-specific error type validated.",**result}
    finally:BUSY.release()
