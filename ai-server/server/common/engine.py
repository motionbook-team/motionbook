"""Generic expert/user pose comparison, independent of exercise-specific analyzers."""
from .compare import evaluate
from .normalize import from_pose, view_signature
from .profile import read_profile

class ComparisonError(Exception):
    def __init__(self, code, message):
        self.code = code
        super().__init__(message)


def run(user_video, reference_profile_path, work_dir):
    from .pose import extract_user
    try:
        profile = read_profile(reference_profile_path)
    except (ValueError, KeyError, OSError) as exc:
        raise ComparisonError("PROFILE_OUTDATED", "Reference profile is not ready.") from exc
    try:
        user_pose = extract_user(user_video, work_dir / "user-pose.json")
        if profile.get("model") and user_pose.get("model") and profile["model"] != user_pose["model"]:
            raise ComparisonError("MODEL_MISMATCH", "Reference and user pose model versions differ.")
        user_frames = from_pose(user_pose)
        ref_view, user_view = profile.get("viewSignature"), view_signature(user_pose)
        if ref_view is not None and user_view is not None:
            if min(ref_view, user_view) > 0.05 and max(ref_view, user_view) / min(ref_view, user_view) > 2.8:
                raise ComparisonError("VIEW_MISMATCH", "Camera views are too different.")
        mode, difference, score = evaluate(profile["frames"], user_frames)
    except ComparisonError:
        raise
    except ValueError as exc:
        code = str(exc)
        if code not in {"POSE_NOT_DETECTED", "NOT_COMPARABLE", "VIDEO_REJECTED"}:
            code = "NOT_COMPARABLE"
        raise ComparisonError(code, "Video cannot be reliably compared.") from exc
    # Confidence expresses available keypoint evidence, not clinical certainty.
    confidence = round(min(float(profile.get("coverage") or 0),
                           float(user_pose.get("coverage") or 0)), 3)
    if confidence < 0.70:
        raise ComparisonError("POSE_NOT_DETECTED", "Insufficient visible landmarks.")
    # Human-readable differences are derived from measured joint angles.
    from statistics import median
    joint_names = set().union(*(f["angles"] for f in profile["frames"]))
    joint_names &= set().union(*(f["angles"] for f in user_frames))
    regions = {}
    for joint in joint_names:
        expert = [f["angles"][joint] for f in profile["frames"] if joint in f["angles"]]
        trainee = [f["angles"][joint] for f in user_frames if joint in f["angles"]]
        if len(expert) < 5 or len(trainee) < 5:
            continue
        region = joint.split("_")[1].upper()
        regions.setdefault(region, []).append(abs(median(expert) - median(trainee)))
    ranked = sorted(((region, sum(vals)/len(vals)) for region, vals in regions.items()),
                    key=lambda item: item[1], reverse=True)[:3]
    differences = [{"region": region, "angleDifference": round(delta, 1),
                    "severity": "LOW" if delta < 15 else "MODERATE" if delta < 30 else "HIGH"}
                   for region, delta in ranked]
    names = {"ELBOW": "팔꿈치", "SHOULDER": "어깨",
             "HIP": "골반", "KNEE": "무릎"}
    if ranked and ranked[0][1] >= 10:
        region, _ = ranked[0]
        feedback = [f"{names.get(region, region)} 각도가 기준 영상과 차이가 납니다. 촬영 방향을 맞추고 재확인해 주세요."]
    else:
        feedback = ["측정한 관절 각도의 차이가 비교적 작습니다."]
    return {
        "score": score,
        "confidence": confidence,
        "mode": mode,
        "profileVersion": 2,
        "feedback": feedback,
        "differences": differences,
    }
