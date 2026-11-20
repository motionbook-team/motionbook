"""Count complete squat repetitions from aligned angle and pose JSONL files."""

import argparse
from dataclasses import asdict, dataclass
import json
import math
from pathlib import Path
from statistics import median

from analyze_angles import FRAME_FAILURES, JOINT_CONFIDENCE, joint_point


SIDES = ("left", "right")


@dataclass(frozen=True)
class Settings:
    standing_deg: float = 160
    descent_deg: float = 145
    bottom_deg: float = 100
    hold_seconds: float = 0.12
    max_gap_seconds: float = 0.25


@dataclass(frozen=True)
class AttemptSettings:
    min_knee_drop_deg: float = 30
    min_observed_seconds: float = 0.30


def load_jsonl(path):
    with path.open(encoding="utf-8-sig") as source:
        return [json.loads(line) for line in source if line.strip()]


def knee_sample(angle_row, pose_row, side):
    angle = angle_row.get(f"{side}_knee_angle_deg")
    if angle is None or not 0 <= angle <= 180:
        return None
    joints = pose_row["joints"]
    names = [f"{side}_{joint}" for joint in ("hip", "knee", "ankle")]
    try:
        for name in names:
            joint_point(joints, name)
    except ValueError:
        return None
    return angle, min(joints[name]["confidence"] for name in names)


def aligned_samples(angle_rows, pose_rows):
    if not angle_rows or len(angle_rows) != len(pose_rows):
        raise ValueError("Angle and pose JSONL must have the same nonzero frame count.")
    previous_frame, previous_time = -1, -1
    samples = []
    for angle_row, pose_row in zip(angle_rows, pose_rows, strict=True):
        frame, time = angle_row["frame"], angle_row["time_seconds"]
        status = pose_row["status"]
        if (frame, time, angle_row["pose_status"]) != (
            pose_row["frame"], pose_row["time_seconds"], status
        ):
            raise ValueError(f"Angle and pose JSONL disagree at frame {frame}.")
        if frame <= previous_frame or not math.isfinite(time) or time < 0 or time <= previous_time:
            raise ValueError("Frame numbers and timestamps must be in increasing order.")
        knees = {
            side: None if status in FRAME_FAILURES else knee_sample(angle_row, pose_row, side)
            for side in SIDES
        }
        samples.append((time, status, knees))
        previous_frame, previous_time = frame, time
    return samples


def select_side(samples):
    quality = {}
    for side in SIDES:
        confidence = [knees[side][1] for _, _, knees in samples if knees[side] is not None]
        quality[side] = {
            "usable_frames": len(confidence),
            "median_min_joint_confidence": median(confidence) if confidence else None,
        }
    side = max(
        SIDES,
        key=lambda name: (
            quality[name]["usable_frames"],
            quality[name]["median_min_joint_confidence"] or 0,
        ),
    )
    return (side if quality[side]["usable_frames"] else None), quality


def transition_zone(state, angle, settings):
    if state == "ready":
        return "descent" if angle <= settings.descent_deg else None
    if state == "descending" and angle <= settings.bottom_deg:
        return "bottom"
    return "standing" if angle >= settings.standing_deg else None


def record_attempt(attempts, motion, standing_peak, last_observed, status, settings,
                   *, end_seconds=None, reason=None):
    knee_drop = standing_peak - motion["min_knee_angle_deg"]
    duration = last_observed - motion["start_seconds"]
    # Completed reps retain their original definition even with stricter attempt settings.
    if status != "completed" and (
        knee_drop < settings.min_knee_drop_deg
        or duration + 1e-9 < settings.min_observed_seconds
    ):
        return
    attempts.append({
        **motion,
        "end_seconds": end_seconds,
        "last_observed_seconds": last_observed,
        "standing_knee_angle_deg": standing_peak,
        "max_knee_drop_deg": round(knee_drop, 3),
        "observed_seconds": round(duration, 6),
        "status": status,
        "reason": reason,
    })


def matches_observation_time(anchor_time, observation_time):
    # Use the JSONL timestamp precision, not a widened tracking-gap tolerance.
    return (
        type(anchor_time) in (int, float)
        and math.isfinite(anchor_time)
        and round(anchor_time, 6) == observation_time
    )


def count_reps(samples, side, settings, attempt_settings=AttemptSettings(), *, pose_rows=None):
    if pose_rows is not None and (
        len(pose_rows) != len(samples)
        or any(row["time_seconds"] != sample[0]
               for row, sample in zip(pose_rows, samples))
    ):
        raise ValueError("Tracking metadata must align with repetition samples.")
    state = "seeking_stand"
    repetitions, incomplete = [], []
    attempts = []
    standing_peak = None
    motion = None
    last_valid = None
    zone = None
    started_bent = False
    pending_overlap = False

    for index, (time, pose_status, knees) in enumerate(samples):
        row = pose_rows[index] if pose_rows is not None else {}
        evidence = row.get("tracking_continuity") or {}
        # A hold is tied to the last real observation, never to an overlap frame.
        overlap_expired = last_valid is None or time - last_valid > min(settings.max_gap_seconds, 0.25)
        matched_anchor = (
            evidence.get("version") == 1
            and evidence.get("matched") is True
            and last_valid is not None
            and matches_observation_time(evidence.get("anchor_time"), last_valid)
        )
        sample = knees[side] if side else None
        gap = last_valid is not None and time - last_valid > settings.max_gap_seconds
        overlap = (
            pose_status == "multiple_people"
            and row.get("tracking_status") == "overlap"
            and matched_anchor
            and not overlap_expired
        )
        if overlap:
            pending_overlap = True
            zone = None
            continue
        safe_return = (
            pending_overlap and matched_anchor and not overlap_expired
            and row.get("tracking_status") == "tracked" and sample is not None
        )
        interrupted_return = pending_overlap and not safe_return
        if pose_status == "multiple_people" or gap or interrupted_return:
            if motion is not None:
                reason = "multiple_people" if pose_status == "multiple_people" or interrupted_return else "tracking_gap"
                incomplete.append({**motion, "reason": reason})
                record_attempt(attempts, motion, standing_peak, last_valid,
                               "unassessable", attempt_settings, reason=reason)
            motion = None
            standing_peak = None
            state, zone = "seeking_stand", None
        pending_overlap = False
        if sample is None:
            zone = None
            continue

        angle, _ = sample
        if last_valid is None:
            started_bent = angle <= settings.descent_deg
        last_valid = time
        if state == "ready" and angle >= settings.standing_deg:
            standing_peak = max(standing_peak, angle)

        if motion is not None and angle < motion["min_knee_angle_deg"]:
            motion.update(deepest_seconds=time, min_knee_angle_deg=angle)

        next_zone = transition_zone(state, angle, settings)
        if next_zone is None:
            zone = None
            continue
        if next_zone != zone:
            zone, zone_start = next_zone, time
            zone_min, zone_min_time = angle, time
            zone_max = angle
        else:
            zone_max = max(zone_max, angle)
            if angle < zone_min:
                zone_min, zone_min_time = angle, time
        if time - zone_start + 1e-9 < settings.hold_seconds:
            continue

        if zone == "descent":
            motion = {
                "start_seconds": zone_start,
                "deepest_seconds": zone_min_time,
                "min_knee_angle_deg": zone_min,
            }
            state = "descending"
        elif zone == "bottom":
            state = "bottom_confirmed"
        else:
            if state == "bottom_confirmed":
                repetitions.append({**motion, "completed_seconds": time})
                record_attempt(attempts, motion, standing_peak, time, "completed",
                               attempt_settings, end_seconds=time)
            elif state == "descending":
                incomplete.append({**motion, "reason": "bottom_not_confirmed"})
                shallow = motion["min_knee_angle_deg"] > settings.bottom_deg
                record_attempt(
                    attempts, motion, standing_peak, time,
                    "shallow" if shallow else "incomplete", attempt_settings,
                    end_seconds=time,
                    reason="bottom_not_confirmed" if shallow else "bottom_not_held",
                )
            standing_peak = zone_max
            motion = None
            state = "ready"
        zone = None

    if motion is not None:
        reason = "multiple_people" if pending_overlap else "video_ended_before_completion"
        incomplete.append({**motion, "reason": reason})
        record_attempt(attempts, motion, standing_peak, last_valid,
                       "unassessable" if pending_overlap else "incomplete",
                       attempt_settings, reason=reason)
    return {
        "total_repetitions": len(repetitions),
        "repetitions": repetitions,
        "has_incomplete_motion": started_bent or bool(incomplete),
        "initial_bent_motion_excluded": started_bent,
        "incomplete_motions": incomplete,
        "attempt_detection": {
            "parameters": asdict(attempt_settings),
            "attempt_count": len(attempts),
            "completed_rep_count": len(repetitions),
            "shallow_attempt_count": sum(row["status"] == "shallow" for row in attempts),
            "incomplete_attempt_count": sum(row["status"] == "incomplete" for row in attempts),
            "unassessable_attempt_count": sum(row["status"] == "unassessable" for row in attempts),
            "attempts": attempts,
        },
    }


def save_plot(samples, side, settings, repetitions, path):
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    figure = Figure(figsize=(10, 4.8), layout="constrained")
    FigureCanvasAgg(figure)
    axis = figure.subplots()
    times = [time for time, _, _ in samples]
    for name, color in (("left", "#245a81"), ("right", "#a65530")):
        values = [knees[name][0] if knees[name] is not None else None for _, _, knees in samples]
        axis.plot(
            times, values, color=color, alpha=1 if name == side else 0.45,
            label=f"{name.title()} (selected)" if name == side else name.title(),
        )
    axis.axhline(settings.standing_deg, color="#656a68", linestyle="--", label="Standing threshold")
    axis.axhline(settings.bottom_deg, color="#656a68", linestyle=":", label="Bottom threshold")
    for index, rep in enumerate(repetitions, start=1):
        time = rep["completed_seconds"]
        axis.axvline(time, color="#268353", linewidth=1.5)
        axis.text(time, 1, f"#{index}", transform=axis.get_xaxis_transform(), ha="center", va="bottom")
    axis.set(xlabel="Video time (s)", ylabel="Knee angle (deg)", ylim=(0, 185))
    axis.set_title("Squat repetitions | Green markers show confirmed completions", pad=18)
    axis.grid(alpha=0.2)
    axis.legend(loc="lower right")
    figure.savefig(path, dpi=160)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("angles_jsonl", type=Path)
    parser.add_argument("pose_jsonl", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--plot", type=Path, help="Optional PNG, requires Matplotlib")
    for key, default in asdict(Settings()).items():
        parser.add_argument("--" + key.replace("_", "-"), type=float, default=default)
    defaults = AttemptSettings()
    parser.add_argument("--attempt-min-knee-drop-deg", type=float, default=defaults.min_knee_drop_deg)
    parser.add_argument("--attempt-min-observed-seconds", type=float, default=defaults.min_observed_seconds)
    args = parser.parse_args()
    attempt_settings = AttemptSettings(args.attempt_min_knee_drop_deg, args.attempt_min_observed_seconds)
    if not (
        0 < attempt_settings.min_knee_drop_deg <= 180
        and math.isfinite(attempt_settings.min_observed_seconds)
        and attempt_settings.min_observed_seconds > 0
    ):
        parser.error("Attempt knee drop must be in (0, 180] and duration must be positive and finite.")
    settings = Settings(**{key: getattr(args, key) for key in asdict(Settings())})
    if not 0 <= settings.bottom_deg < settings.descent_deg < settings.standing_deg <= 180:
        parser.error("Require 0 <= bottom-deg < descent-deg < standing-deg <= 180.")
    if not all(math.isfinite(value) and value > 0 for value in (settings.hold_seconds, settings.max_gap_seconds)):
        parser.error("hold-seconds and max-gap-seconds must be positive finite numbers.")
    targets = [args.output] + ([args.plot] if args.plot else [])
    inputs = {args.angles_jsonl.resolve(), args.pose_jsonl.resolve()}
    if args.output.suffix.lower() != ".json" or (args.plot and args.plot.suffix.lower() != ".png"):
        parser.error("Use .json for --output and .png for --plot.")
    if any(path.exists() or path.resolve() in inputs for path in targets):
        parser.error("Choose new output paths. Input and existing files are preserved.")

    try:
        pose_rows = load_jsonl(args.pose_jsonl)
        samples = aligned_samples(load_jsonl(args.angles_jsonl), pose_rows)
        side, quality = select_side(samples)
        summary = {
            "selected_side": side,
            "side_quality": quality,
            "parameters": {**asdict(settings), "min_joint_confidence": JOINT_CONFIDENCE},
            **count_reps(samples, side, settings, attempt_settings, pose_rows=pose_rows),
        }
        for path in targets:
            path.parent.mkdir(parents=True, exist_ok=True)
        if args.plot:
            save_plot(samples, side, settings, summary["repetitions"], args.plot)
        with args.output.open("x", encoding="utf-8") as target:
            json.dump(summary, target, indent=2)
            target.write("\n")
    except ImportError:
        parser.exit(1, "Matplotlib is required for --plot. Run without --plot for JSON only.\n")
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(1, f"Error: {error}\n")
    print(f"Repetitions: {summary['total_repetitions']} | Selected knee: {side or 'unavailable'}")


if __name__ == "__main__":
    main()
