"""Original frames and source presentation timestamps for the offline prototype."""
import hashlib
import json
import os
from pathlib import Path
import platform
from statistics import median
import subprocess
from time import perf_counter

import cv2
import numpy as np


def sha(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)+"\n", encoding="utf-8")


def json_lines(path, data):
    with path.open("w", encoding="utf-8") as file:
        for row in data:
            file.write(json.dumps(row, ensure_ascii=False, separators=(",",":"), allow_nan=False)+"\n")


def probe(video, ffprobe):
    cmd = [str(ffprobe), "-v", "error", "-select_streams", "v:0", "-show_streams", "-show_frames",
           "-show_entries", "stream=codec_name,width,height,avg_frame_rate,duration:frame=best_effort_timestamp_time,pkt_duration_time,duration_time",
           "-of", "json", str(video)]
    obj = json.loads(subprocess.check_output(cmd, text=True, encoding="utf-8"))
    if len(obj.get("streams", [])) != 1 or not obj.get("frames"):
        raise ValueError("Input must have a decodable video stream with frames")
    frames = obj["frames"]
    if any("best_effort_timestamp_time" not in f for f in frames):
        raise ValueError("Source has frames without presentation timestamps")
    original = np.array([float(f["best_effort_timestamp_time"]) for f in frames])
    times = original-original[0]
    if not np.isfinite(times).all() or np.any(np.diff(times) <= 0):
        raise ValueError("Presentation timestamps must be finite and strictly increasing")
    stream = obj["streams"][0]
    rate_num, rate_den = (int(x) for x in stream["avg_frame_rate"].split("/"))
    period = median(np.diff(times)) if len(times) > 1 else rate_den/rate_num if rate_num else 1/25
    stamp = frames[-1].get("duration_time", frames[-1].get("pkt_duration_time"))
    last = float(stamp) if stamp and float(stamp) > 0 else float(period)
    return dict(codec=stream["codec_name"], width=stream["width"], height=stream["height"],
                source_start_s=float(original[0]), frame_count=len(times), period_s=float(period),
                fps=rate_num/rate_den if rate_den else 1/period, duration_s=float(times[-1])+last,
                last_frame_duration_s=last, timestamp_source="ffprobe best_effort_timestamp_time",
                variable_intervals=bool(len(times)>2 and np.ptp(np.diff(times)) > .002)), times


def decode(video, count):
    capture = cv2.VideoCapture(str(video))
    if not capture.isOpened():
        raise ValueError(f"OpenCV cannot open {video}")
    try:
        for i in range(count):
            ok, frame = capture.read()
            if not ok:
                raise EOFError(f"Decode ended at source frame {i}, expected {count} frames")
            yield i, frame
        ok, _ = capture.read()
        if ok:
            raise ValueError("Decoder returned extra frames beyond the timestamp inventory")
    finally:
        capture.release()


def candidates(result, shape):
    if result.boxes is None or result.keypoints is None or not len(result.boxes):
        return []
    pixels = result.keypoints.data.cpu().numpy()
    boxes = result.boxes.xyxyn.cpu().numpy()
    scores = result.boxes.conf.cpu().numpy()
    if pixels.shape != (len(boxes), 17, 3):
        raise ValueError("Expected 17 COCO joints with confidence for each detected person")
    h,w = shape
    scale = np.array([w,h,1], dtype=float)
    return [
        dict(candidateIndex=i, boxXyxyNormalized=box.tolist(), boxConfidence=float(score),
             keypointsPx=joint.tolist(), keypoints=(joint/scale).tolist())
        for i,(box,score,joint) in enumerate(zip(boxes,scores,pixels,strict=True))
    ]


def run(video, weights, ffprobe, out, device="cpu", threads=4, image_size=640):
    from time import perf_counter
    os.environ.setdefault("YOLO_CONFIG_DIR", str(out/"ultralytics-config"))
    os.environ.setdefault("YOLO_AUTOINSTALL", "false")
    import torch
    import ultralytics
    from ultralytics import YOLO

    torch.set_num_threads(threads)
    cv2.setNumThreads(2)
    t = perf_counter()
    info, times = probe(video, ffprobe)
    probe_s = perf_counter()-t
    t = perf_counter()
    model = YOLO(str(weights), task="pose")
    model_s = perf_counter()-t
    raw, decode_s, infer_s, export_s = [], 0., 0., 0.
    next_decode = perf_counter()
    for i, frame in decode(video,len(times)):
        decode_s += perf_counter()-next_decode
        shape = frame.shape[:2]
        if raw and shape != (info["analysis_height"],info["analysis_width"]):
            raise ValueError("Variable frame dimensions require a normalized input clip")
        info["analysis_height"],info["analysis_width"] = shape
        now = perf_counter()
        result = model.predict(frame, device=device, imgsz=image_size, conf=.25, iou=.7,
                               classes=[0], verbose=False)[0]
        infer_s += perf_counter()-now
        now = perf_counter()
        raw.append(dict(frame=i, time=float(times[i]), candidates=candidates(result,shape)))
        export_s += perf_counter()-now
        if (i+1) % 100 == 0:
            print(f"Inferred {i+1}/{len(times)}", flush=True)
        next_decode = perf_counter()
    video_info = dict(info, path=str(video), sha256=sha(video))
    manifest = dict(video=video_info, mode="FRESH_YOLO_INFERENCE", model=dict(
        weight=str(weights), sha256=sha(weights), image_size=image_size, detect_conf=.25,
        nms_iou=.7, person_classes=[0], device=device, torch_threads=threads,
        python=platform.python_version(), torch=torch.__version__, ultralytics=ultralytics.__version__,
        opencv=cv2.__version__, numpy=np.__version__, cpu=os.environ.get("PROCESSOR_IDENTIFIER",platform.processor()),
        cuda_available=torch.cuda.is_available()),
        seconds=dict(probe=probe_s, model_load=model_s, decode=decode_s, yolo=infer_s, coordinates_export=export_s))
    write_json(out/"inference.json", manifest)
    json_lines(out/"raw-pose.jsonl",raw)
    return manifest, raw
