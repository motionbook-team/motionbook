"""Extract and review squat pose landmarks without scoring the movement."""

import argparse
from collections import Counter
from contextlib import ExitStack
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory

import cv2
try:
    from ultralytics import YOLO
except ImportError:  # Allow pose-logic tests to run without the heavyweight model runtime.
    YOLO = None

from detect_facing import EARS, NOSE, detect_facing
from target_tracking import Box, TargetTracker


JOINTS = (
    ("left_shoulder", 5, "L Sh"),
    ("right_shoulder", 6, "R Sh"),
    ("left_hip", 11, "L Hip"),
    ("right_hip", 12, "R Hip"),
    ("left_knee", 13, "L Knee"),
    ("right_knee", 14, "R Knee"),
    ("left_ankle", 15, "L Ankle"),
    ("right_ankle", 16, "R Ankle"),
)
CONNECTIONS = (
    ("left_shoulder", "right_shoulder"),
    ("left_hip", "right_hip"),
    ("left_shoulder", "left_hip"),
    ("right_shoulder", "right_hip"),
    ("left_hip", "left_knee"),
    ("right_hip", "right_knee"),
    ("left_knee", "left_ankle"),
    ("right_knee", "right_ankle"),
)
DEFAULT_MODEL = Path(__file__).resolve().parents[2] / "yolo26n-pose.pt"


def extract_joints(keypoints, width, height, threshold):
    status, joints, _ = _extract_joints_and_points(keypoints, width, height, threshold)
    return status, joints


def _extract_joints_and_points(keypoints, width, height, threshold):
    if keypoints is None or len(keypoints) == 0:
        return "no_person", {}, None
    if len(keypoints) > 1:
        return "multiple_people", {}, None

    points = keypoints.data[0].cpu().tolist()
    joints = {}
    for name, index, _ in JOINTS:
        x, y, confidence = points[index]
        if not all(map(math.isfinite, (x, y, confidence))):
            joints[name] = None
            continue
        visible = confidence >= threshold and 0 <= x < width and 0 <= y < height
        joints[name] = {"x": x, "y": y, "confidence": confidence, "visible": visible}

    count = sum(bool(joint and joint["visible"]) for joint in joints.values())
    status = "complete" if count == len(JOINTS) else "partial" if count else "no_reliable_joints"
    return status, joints, points


def _face_points(points, height):
    if points is None:
        return None
    face = [None] * (EARS[-1] + 1)
    for index in (NOSE, *EARS):
        if 0 <= points[index][1] < height:
            face[index] = points[index]
    return face


def draw_pose(frame, status, joints):
    locations = {
        name: (round(joint["x"]), round(joint["y"]))
        for name, joint in joints.items()
        if joint and joint["visible"]
    }
    for start, end in CONNECTIONS:
        if start in locations and end in locations:
            cv2.line(frame, locations[start], locations[end], (224, 207, 48), 3, cv2.LINE_AA)
    for name, _, label in JOINTS:
        if name not in locations:
            continue
        x, y = locations[name]
        color = (117, 224, 130) if name.startswith("left_") else (36, 164, 255)
        cv2.circle(frame, (x, y), 6, color, -1, cv2.LINE_AA)
        cv2.putText(frame, f"{label} {joints[name]['confidence']:.2f}", (x + 8, max(16, y - 8)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 2, cv2.LINE_AA)
    if status != "complete":
        cv2.putText(frame, status.replace("_", " "), (14, 30), cv2.FONT_HERSHEY_SIMPLEX,
                    0.65, (36, 164, 255), 2, cv2.LINE_AA)


def analyze(video, model_path, output, threshold, target_point=None, *, facing_output=None):
    coordinates = output.with_suffix(".jsonl")
    if not video.is_file() or not model_path.is_file():
        raise ValueError("The input video and local model must both exist.")
    if output.suffix.lower() != ".mp4":
        raise ValueError("Output must end in .mp4.")
    if any(path.exists() or path.resolve() == video.resolve() for path in (output, coordinates)):
        raise ValueError("Choose a new output name. Input and existing files are preserved.")

    if facing_output is not None:
        if facing_output.suffix.lower() != ".json":
            raise ValueError("Facing output must end in .json.")
        if facing_output.exists() or facing_output.resolve() in {
            path.resolve() for path in (video, model_path, output, coordinates)
        }:
            raise ValueError("Choose a new facing output path. Input and existing files are preserved.")

    if YOLO is None:
        raise RuntimeError("Install ai-server/requirements.txt to run YOLO pose extraction.")
    model = YOLO(str(model_path))
    if model.task != "pose" or model.model.yaml.get("kpt_shape") != [17, 3]:
        raise ValueError("Use a COCO 17-keypoint pose model with confidence scores.")

    output.parent.mkdir(parents=True, exist_ok=True)
    statuses = Counter()
    facing_frames = []
    tracker = TargetTracker(target_point)
    with TemporaryDirectory(dir=output.parent) as scratch:
        temp_video = Path(scratch) / "pose.mp4"
        temp_coordinates = Path(scratch) / "pose.jsonl"
        with ExitStack() as resources:
            capture = cv2.VideoCapture(str(video))
            resources.callback(capture.release)
            fps = capture.get(cv2.CAP_PROP_FPS)
            ok, frame = capture.read()
            if not capture.isOpened() or not ok or not math.isfinite(fps) or fps <= 0:
                raise ValueError("Cannot read a frame and frame rate from the input video.")

            height, width = frame.shape[:2]
            writer = cv2.VideoWriter(str(temp_video), cv2.VideoWriter_fourcc(*"mp4v"),
                                     fps, (width, height))
            resources.callback(writer.release)
            if not writer.isOpened():
                raise ValueError("Could not open the MP4 writer.")
            log = resources.enter_context(temp_coordinates.open("w", encoding="utf-8"))
            frame_index = 0
            while ok:
                result = model.predict(frame, verbose=False)[0]
                boxes = [Box(*values) for values in result.boxes.xyxy.cpu().tolist()]
                target, tracking_status = tracker.select(frame, boxes, frame_index / fps)
                target_box = None
                points = None
                if target is None:
                    # Keep existing downstream status semantics. Ambiguity immediately
                    # aborts an active rep; missing targets use its tracking-gap rule.
                    uncertain = tracking_status in {
                        "ambiguous_initial_target", "ambiguous_match", "overlap",
                        "target_point_not_unique",
                    }
                    status, joints = ("multiple_people" if uncertain else "no_person"), {}
                else:
                    target_box = boxes[target]
                    status, joints, points = _extract_joints_and_points(
                        result.keypoints[target:target + 1], width, height, threshold
                    )
                    cv2.rectangle(
                        frame,
                        (round(target_box.x1), round(target_box.y1)),
                        (round(target_box.x2), round(target_box.y2)),
                        (125, 220, 110), 2, cv2.LINE_AA,
                    )
                if target is None:
                    cv2.putText(
                        frame, tracking_status.replace("_", " "), (14, 54),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.6, (36, 164, 255), 2, cv2.LINE_AA,
                    )
                # 추적에 실패한 프레임도 전체 방향 판별 프레임 수에 포함합니다.
                facing_frames.append(_face_points(points, height))
                statuses[status] += 1
                draw_pose(frame, status, joints)
                writer.write(frame)
                log.write(json.dumps({
                    "frame": frame_index,
                    "time_seconds": round(frame_index / fps, 6),
                    "status": status,
                    "joints": joints,
                    "tracking_status": tracking_status,
                    **({"tracking_continuity": tracker.continuity}
                       if tracker.continuity is not None else {}),
                    "person_count": len(boxes),
                    "target_box": (
                        [target_box.x1, target_box.y1, target_box.x2, target_box.y2]
                        if target_box is not None else None
                    ),
                }) + "\n")
                frame_index += 1
                ok, frame = capture.read()
        temp_video.rename(output)
        temp_coordinates.rename(coordinates)

    print(f"Frames: {sum(statuses.values())} | {dict(statuses)}")
    print(f"Video: {output}")
    print(f"Joint coordinates: {coordinates}")
    facing = detect_facing(facing_frames, frame_width=width)
    print(f"Facing: {json.dumps(facing)}")
    if facing_output is not None:
        facing_output.parent.mkdir(parents=True, exist_ok=True)
        with facing_output.open("x", encoding="utf-8") as result:
            json.dump({"facing": facing}, result)
            result.write("\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path, help="Path to a local squat video")
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--output", type=Path, required=True, help="New annotated MP4 path")
    parser.add_argument("--facing-output", type=Path, help="Optional new facing JSON path")
    parser.add_argument("--joint-confidence", type=float, default=0.5)
    parser.add_argument(
        "--target-point", type=float, nargs=2, metavar=("X", "Y"),
        help="Target point in the first usable frame, normalized from 0 to 1",
    )
    args = parser.parse_args()
    if args.target_point and not all(0 <= coordinate <= 1 for coordinate in args.target_point):
        parser.error("--target-point coordinates must be between 0 and 1.")
    if not 0 < args.joint_confidence <= 1:
        parser.error("--joint-confidence must be greater than 0 and at most 1.")
    try:
        analyze(args.video, args.model, args.output, args.joint_confidence, args.target_point,
                facing_output=args.facing_output)
    except (ValueError, OSError) as error:
        parser.exit(1, f"Error: {error}\n")


if __name__ == "__main__":
    main()
