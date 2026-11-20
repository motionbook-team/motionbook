"""Extract COCO-17 keypoints and validate a reference video's pose visibility.

Usage: python analyze_pose.py --input path.mp4 --output path.json
Exits non-zero on unavailable model/infrastructure and on rejected videos.
"""
import argparse
import json
import os
import sys
from pathlib import Path

import cv2
try:
    from ultralytics import YOLO
except ImportError:  # Keep API and validation tests independent from the model runtime.
    YOLO = None

# COCO-17: shoulders(5,6), elbows(7,8), wrists(9,10),
# hips(11,12), knees(13,14), ankles(15,16).
CORE = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]
MIN_CONF = 0.30


def analyze(video: Path, output: Path, model_name: str | None = None, sample_fps: float = 5.0) -> None:
    if YOLO is None:
        raise RuntimeError("Install ai-server/requirements.txt to run YOLO pose analysis.")
    model_name = str(model_name or os.environ.get("MOTIONBOOK_POSE_MODEL") or
                     (Path(__file__).resolve().parent.parent / "yolo26n-pose.pt"))
    model = YOLO(model_name)
    capture = cv2.VideoCapture(str(video))
    if not capture.isOpened():
        raise ValueError("VIDEO_REJECTED: 영상 파일을 열 수 없습니다.")
    fps = capture.get(cv2.CAP_PROP_FPS)
    frames = capture.get(cv2.CAP_PROP_FRAME_COUNT)
    frame_width = capture.get(cv2.CAP_PROP_FRAME_WIDTH)
    frame_height = capture.get(cv2.CAP_PROP_FRAME_HEIGHT)
    if fps <= 0 or frames <= 0:
        capture.release()
        raise ValueError("VIDEO_REJECTED: 영상의 길이를 읽을 수 없습니다.")

    if not 1 <= sample_fps <= 30:
        raise ValueError("INVALID_SAMPLE_FPS")
    last_sample_bucket = -1
    samples = []
    seen = 0
    frame_index = 0
    try:
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            sample_bucket = round(frame_index * sample_fps / fps)
            if sample_bucket == last_sample_bucket:
                frame_index += 1
                continue
            last_sample_bucket = sample_bucket
            result = model.predict(frame, conf=0.25, verbose=False, imgsz=640)[0]
            if result.keypoints is not None and len(result.keypoints) >= 1:
                keypoints = result.keypoints
                boxes = result.boxes.xyxy
                areas = (boxes[:, 2] - boxes[:, 0]) * (boxes[:, 3] - boxes[:, 1])
                selected = int(areas.argmax().item())
                coords = keypoints.xyn[selected].cpu().numpy().tolist()
                confidence = keypoints.conf
                scores = (confidence[selected].cpu().numpy().tolist()
                          if confidence is not None else [1.0] * len(coords))
                visible = sum(scores[i] >= MIN_CONF for i in CORE)
                if visible >= 6:
                    seen += 1
                samples.append({
                    "time": round(frame_index / fps, 3),
                    "keypoints": [[round(float(x), 5), round(float(y), 5),
                                   round(float(c), 4)]
                                  for (x, y), c in zip(coords, scores)],
                    "visibleCore": visible,
                })
            else:
                samples.append({"time": round(frame_index / fps, 3),
                                "keypoints": None, "visibleCore": 0})
            frame_index += 1
    finally:
        capture.release()

    coverage = seen / len(samples) if samples else 0.0
    if len(samples) < 5 or coverage < 0.70:
        raise ValueError(f"VIDEO_REJECTED: 충분한 동작을 확인하지 못했습니다. coverage={coverage:.2f}")
    output.parent.mkdir(parents=True, exist_ok=True)
    result = {
        "schemaVersion": 1,
        "model": model_name,
        "aspectRatio": round(float(frame_width) / max(1.0, float(frame_height)), 6),
        "videoDurationSeconds": round(frames / fps, 3),
        "sampleFps": round(len(samples) / (frame_index / fps), 3),
        "sampledFrames": len(samples),
        "validFrames": seen,
        "coverage": round(coverage, 4),
        "samples": samples,
    }
    output.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--model", default=None)
    parser.add_argument("--sample-fps", type=float, default=5.0)
    args = parser.parse_args()
    try:
        analyze(Path(args.input), Path(args.output), args.model, sample_fps=args.sample_fps)
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
