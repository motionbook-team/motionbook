"""MotionBook isolated offline research entry point. Run with --help."""
import argparse
from collections import Counter
import json
import os
from pathlib import Path
import shutil
import sys
from time import perf_counter

import numpy as np

from observations import track, construct_features
from posture import analyze_sets, clean_reference, csv_out, feature_rows
from segmentation import signals, split_sets
from video_io import json_lines, probe, run, sha, write_json


def positive(x):
    v=float(x)
    if not np.isfinite(v) or v<=0:
        raise argparse.ArgumentTypeError("must be finite and positive")
    return v


def input_file(p, description):
    if p is None or not p.is_file():
        raise ValueError(f"Missing {description}: {p}")
    return p.resolve()


def inferred_cache(path, video, out, ffprobe):
    capture = path/"inference.json"
    raw_pose = path/"raw-pose.jsonl"
    meta = json.loads(capture.read_text(encoding="utf-8"))
    raw = feature_rows(raw_pose)
    info,times = probe(video,ffprobe)
    if (sha(video) != meta["video"]["sha256"] or len(times)!=len(raw)
        or [r["frame"] for r in raw]!=list(range(len(times)))
        or not np.allclose(times,[r["time"] for r in raw],atol=1e-7,rtol=0)):
        raise ValueError("Regression cache does not match the video hash and frame timestamps")
    meta["upstream_inference_seconds"] = meta.pop("seconds")
    meta["mode"] = "REPLAY_EXISTING_COORDINATES"
    meta["replay_provenance"] = dict(pose_sha256=sha(raw_pose),manifest_sha256=sha(capture))
    shutil.copyfile(raw_pose,out/"raw-pose.jsonl")
    write_json(out/"inference.json",meta)
    return meta,raw


def observations(output, video, manifest, raw, exercise):
    raw_frames = manifest["video"]
    time = np.array([r["time"] for r in raw],dtype=float)
    t = perf_counter()
    tracks,segments,pixels,reasons,_ = track(raw,raw_frames["analysis_width"],raw_frames["analysis_height"],raw_frames["period_s"])
    tracking_time = perf_counter()-t
    t = perf_counter()
    masked,clean,sources,values = construct_features(output,video.stem,tracks,time,segments,pixels,reasons)
    evidence = signals(masked,tracks,exercise)
    split,sets = split_sets(time,raw_frames["period_s"],evidence,segments,[t["trackerId"] for t in tracks])
    return dict(time=time,tracks=tracks,segments=segments,clean=clean,sources=sources,
                evidence=evidence,frames=split,sets=sets,tracking_s=tracking_time,
                features_and_segmentation_s=perf_counter()-t)


def parse():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--video",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    p.add_argument("--model",type=Path,default=Path(os.environ.get("PLANK_MODEL","yolo26n-pose.pt")))
    for name in ("ffmpeg","ffprobe"):
        p.add_argument(f"--{name}",type=Path,default=Path(shutil.which(name) or name))
    p.add_argument("--exercise",choices=("auto","forearm","variant"),default="auto")
    p.add_argument("--goal-seconds",type=positive)
    p.add_argument("--reference-video",type=Path)
    p.add_argument("--regression-cache",type=Path,help="explicit replay using this prototype's inference.json and raw-pose.jsonl")
    p.add_argument("--device",default="cpu")
    p.add_argument("--threads",type=int,default=4)
    p.add_argument("--image-size",type=int,default=640)
    p.add_argument("--no-render",action="store_true")
    return p.parse_args()


def main(args):
    t0 = perf_counter()
    if args.threads<1 or args.image_size<32 or args.image_size%32:
        raise ValueError("Use at least one torch thread and an image size that is a multiple of 32")
    video=input_file(args.video,"input video")
    ffprobe=input_file(args.ffprobe,"ffprobe")
    ffmpeg=input_file(args.ffmpeg,"ffmpeg") if not args.no_render else None
    model=input_file(args.model,"YOLO pose model") if not args.regression_cache or args.reference_video else None
    reference=input_file(args.reference_video,"reference video") if args.reference_video else None
    if reference and (reference==video or sha(reference)==sha(video)):
        raise ValueError("Reference video must differ from the analyzed video")
    out=args.output.resolve()
    out.mkdir(parents=True,exist_ok=False)
    if args.regression_cache:
        manifest,raw=inferred_cache(args.regression_cache.resolve(),video,out,ffprobe)
    else:
        manifest,raw=run(video,model,ffprobe,out,args.device,args.threads,args.image_size)
    info=manifest["video"]
    b=observations(out,video,manifest,raw,args.exercise)

    expert,expert_info = {},dict(status="NOT_PROVIDED")
    reference_seconds = 0.
    if reference:
        started=perf_counter()
        target=out/"reference"
        target.mkdir()
        if args.regression_cache and manifest["model"]["sha256"]!=sha(model):
            raise ValueError("Reference and replay use different checkpoints")
        ref_manifest,ref_raw=run(reference,model,ffprobe,target,args.device,args.threads,args.image_size)
        rb=observations(target,reference,ref_manifest,ref_raw,"forearm")
        expert=clean_reference(feature_rows(target/"features.jsonl"),rb["time"],rb["frames"],rb["sets"])
        expert_info=dict(status="EMPIRICAL_SUPPLIED_RANGE" if expert else "REFERENCE_UNUSABLE",
                         path=str(reference),sha256=sha(reference),
                         channels={f"{s}.{k}":v for (s,k),v in expert.items()},
                         independent_validation="NOT_MEASURED")
        reference_seconds=perf_counter()-started

    t=perf_counter()
    references,events,axes,overlay=analyze_sets(b["frames"],b["sets"],feature_rows(out/"features.jsonl"),
                                               b["time"],b["segments"],info,args.goal_seconds,expert)
    posture_s=perf_counter()-t
    source_counts=Counter(b["sources"].flat)
    candidate_links = {s["set_id"]: s["possible_same_set_as"] for s in b["sets"]}
    for i,row in enumerate(b["frames"]):
        row["possible_same_set_as"] = candidate_links.get(row["set_id"])
        row.update(signal=b["evidence"][i]["signal"], reason=b["evidence"][i]["reason"],
                   tracker_id=b["tracks"][i]["trackerId"], segment=int(b["segments"][i]),
                   tracking=b["tracks"][i]["trackingState"], laterality=b["tracks"][i]["lateralityState"])
    json_lines(out/"tracking.jsonl",b["tracks"])
    json_lines(out/"support-evidence.jsonl",b["evidence"])
    csv_out(out/"frames.csv",b["frames"])
    csv_out(out/"sets.csv",b["sets"],("set_id",))
    csv_out(out/"references.csv",references,("set_id","side","feature","reference"))
    csv_out(out/"events.csv",events,("set_id","side","feature","reference","classification"))
    csv_out(out/"posture.csv",axes)
    status=("SUPPORTED_SET_CANDIDATES" if b["sets"] else
            "NO_PERSON_OBSERVED" if not any(x["candidates"] for x in raw) else
            "VARIANT_OR_SCOPE_WITHHELD" if any(e["signal"]=="VARIANT" for e in b["evidence"]) else
            "NO_CONFIRMED_SUPPORT_CANDIDATE")
    render_result={}
    started=perf_counter()
    if not args.no_render:
        os.environ.setdefault("MPLCONFIGDIR",str(out/"mpl-cache"))
        from render import render,graph
        render_result=render(out,video,ffmpeg,info,b["time"],b["frames"],b["tracks"],raw,b["clean"],
                             b["sources"],b["evidence"],overlay)
        video_s=perf_counter()-started
        started=perf_counter()
        graph(out,b["time"],b["frames"],axes,b["sets"],events)
        graph_s=perf_counter()-started
    else:
        video_s,graph_s=None,None
    total=perf_counter()-t0
    summary=dict(schema="motionbook-plank-research-v1", status=status, analysis_mode=manifest["mode"],
        input=info, model=manifest["model"], exercise_scope=args.exercise,
        supported_exercise="LATERAL_BASIC_FOREARM_PLANK_GEOMETRY",
        tracking=dict(method="IOU_GREEDY_0_35_WITH_CONSERVATIVE_EXISTING_SELECTOR",
                      statuses=Counter(t["trackingState"] for t in b["tracks"]),
                      laterality=Counter(t["lateralityState"] for t in b["tracks"]),
                      assigned_frames=int((b["segments"]>=0).sum())),
        state_counts=Counter(f["state"] for f in b["frames"]),joint_sources=dict(source_counts),
        sets=b["sets"],event_hypotheses=len(events),experiential_reference=expert_info,
        unresolved=["independent anatomic and exercise-event labels","actual physical contact and load",
                    "confirmed service goal credit and score"],
        processing=dict(timing={**manifest.get("seconds",{}),"tracking":b["tracking_s"],
                        "features_and_segmentation":b["features_and_segmentation_s"],"posture_events":posture_s,
                        "reference":reference_seconds,"render_video":video_s,"render_graph":graph_s,"wall":total},
                        effective_fps=info["frame_count"]/total,
                        upstream_inference_seconds=manifest.get("upstream_inference_seconds"),preview=render_result))
    write_json(out/"summary.json",summary)
    print(f'{status} | {len(raw)} frames | {len(b["sets"])} set candidates | {total:.2f}s',flush=True)
    return summary


if __name__=="__main__":
    try:
        main(parse())
    except (OSError,ValueError,RuntimeError) as exc:
        print(f"PLANK analysis failed: {exc}",file=sys.stderr)
        sys.exit(1)
