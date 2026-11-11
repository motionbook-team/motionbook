"""Calculate per-frame squat angles from extract_pose.py JSONL output."""

import argparse
from collections import Counter
import json
import math
from pathlib import Path


JOINT_CONFIDENCE = 0.5
FRAME_FAILURES = {"no_person", "multiple_people", "no_reliable_joints"}


def joint_point(joints, name):
    joint = joints.get(name)
    if not joint:
        raise ValueError(f"{name}: missing_joint")

    x, y = joint.get("x"), joint.get("y")
    if not all(isinstance(value, (int, float)) and math.isfinite(value) for value in (x, y)):
        raise ValueError(f"{name}: invalid_coordinates")

    confidence = joint.get("confidence")
    if not isinstance(confidence, (int, float)) or not math.isfinite(confidence):
        raise ValueError(f"{name}: missing_confidence")
    if confidence < JOINT_CONFIDENCE:
        raise ValueError(f"{name}: low_confidence")
    if joint.get("visible") is not True:
        raise ValueError(f"{name}: not_visible")
    return x, y


def knee_angle(hip, knee, ankle):
    ux, uy = hip[0] - knee[0], hip[1] - knee[1]
    vx, vy = ankle[0] - knee[0], ankle[1] - knee[1]
    if (ux, uy) == (0, 0) or (vx, vy) == (0, 0):
        raise ValueError("coincident_joint_coordinates")
    cross = ux * vy - uy * vx
    dot = ux * vx + uy * vy
    return math.degrees(math.atan2(abs(cross), dot))


def torso_tilt(shoulder, hip):
    """Angle from image-up to hip-to-shoulder. Image-right is positive."""
    dx, dy = shoulder[0] - hip[0], shoulder[1] - hip[1]
    if (dx, dy) == (0, 0):
        raise ValueError("coincident_joint_coordinates")
    return math.degrees(math.atan2(dx, -dy))


def analyze_frame(frame):
    source_status = frame["status"]
    joints = frame["joints"]
    angles = {}
    errors = {}

    for side in ("left", "right"):
        for metric, joint_names, calculate in (
            ("knee_angle", ("hip", "knee", "ankle"), knee_angle),
            ("torso_tilt", ("shoulder", "hip"), torso_tilt),
        ):
            field = f"{side}_{metric}_deg"
            try:
                if source_status in FRAME_FAILURES:
                    raise ValueError(source_status)
                points = [joint_point(joints, f"{side}_{name}") for name in joint_names]
                angles[field] = round(calculate(*points), 3)
            except ValueError as error:
                angles[field] = None
                errors[field] = str(error)

    status = "complete"
    if errors:
        status = "unavailable" if len(errors) == len(angles) else "partial"
    return {
        "frame": frame["frame"],
        "time_seconds": frame["time_seconds"],
        "pose_status": source_status,
        "status": status,
        **angles,
        "errors": errors,
        "coordinate_system": "image_pixels_x_right_y_down",
        "torso_sign": "image_right_positive_image_left_negative",
    }


def save_plot(rows, path):
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    figure = Figure(figsize=(10, 6), layout="constrained")
    FigureCanvasAgg(figure)
    knee, torso = figure.subplots(2, 1, sharex=True)
    times = [row["time_seconds"] for row in rows]
    for axis, metric, label in (
        (knee, "knee_angle", "Knee angle (deg)"),
        (torso, "torso_tilt", "Torso tilt (deg)"),
    ):
        for side, color, linestyle in (
            ("left", "#245a81", "-"),
            ("right", "#a65530", "--"),
        ):
            axis.plot(
                times,
                [row[f"{side}_{metric}_deg"] for row in rows],
                color=color,
                linestyle=linestyle,
                label=side.title(),
            )
        axis.set_ylabel(label)
        axis.grid(alpha=0.25)
        axis.legend(loc="upper right")
    knee.set_ylim(0, 185)
    torso.axhline(0, color="gray", linewidth=1)
    torso.set_xlabel("Video time (s)")
    figure.suptitle(
        "Squat pose angles | Left and right tracked separately\n"
        "Image pixels: x right, y down. Torso: 0 deg upright, + right, - left."
    )
    figure.savefig(path, dpi=160)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pose_jsonl", type=Path)
    parser.add_argument("--output", type=Path, required=True, help="New angle JSONL path")
    parser.add_argument("--plot", type=Path, help="Optional new PNG path (requires Matplotlib)")
    args = parser.parse_args()

    targets = [args.output] + ([args.plot] if args.plot else [])
    if args.output.suffix.lower() != ".jsonl" or (args.plot and args.plot.suffix.lower() != ".png"):
        parser.error("Use .jsonl for --output and .png for --plot.")
    if any(path.exists() or path.resolve() == args.pose_jsonl.resolve() for path in targets):
        parser.error("Choose new output paths. Input and existing files are preserved.")

    try:
        with args.pose_jsonl.open(encoding="utf-8-sig") as source:
            rows = [analyze_frame(json.loads(line)) for line in source if line.strip()]
        if not rows:
            raise ValueError("The pose JSONL has no frames.")
        for path in targets:
            path.parent.mkdir(parents=True, exist_ok=True)
        if args.plot:
            save_plot(rows, args.plot)
        with args.output.open("x", encoding="utf-8") as target:
            for row in rows:
                target.write(json.dumps(row) + "\n")
    except ImportError:
        parser.exit(1, "Matplotlib is required for --plot. Run without --plot for JSONL only.\n")
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(1, f"Error: {error}\n")

    print(f"Frames: {len(rows)} | {dict(Counter(row['status'] for row in rows))}")


if __name__ == "__main__":
    main()
