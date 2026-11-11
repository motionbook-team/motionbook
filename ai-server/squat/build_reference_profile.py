"""Build a comparison-ready squat profile from the existing analysis files."""

import argparse
from bisect import bisect_left
import json
import math
from pathlib import Path

from analyze_angles import FRAME_FAILURES, joint_point
from attempt_alignment import basic_manifest
from count_reps import SIDES, Settings, aligned_samples, load_jsonl


SIGNALS = ("knee_angle_deg", "torso_tilt_deg")
PHASE_STEPS = 20


def selected_angles(angle_row, pose_row, knee_sample, side):
    errors = {}
    pose_status = pose_row["status"]
    knee_field = f"{side}_knee_angle_deg"
    torso_field = f"{side}_torso_tilt_deg"
    knee = knee_sample[0] if knee_sample is not None else None
    if knee is None:
        errors["knee_angle_deg"] = angle_row.get("errors", {}).get(
            knee_field, "unreliable_knee_sample"
        )

    torso = angle_row.get(torso_field)
    try:
        if pose_status in FRAME_FAILURES:
            raise ValueError(pose_status)
        for joint in ("shoulder", "hip"):
            joint_point(pose_row["joints"], f"{side}_{joint}")
        if torso is None or not math.isfinite(torso):
            raise ValueError(angle_row.get("errors", {}).get(torso_field, "torso_tilt_unavailable"))
    except ValueError as error:
        torso = None
        errors["torso_tilt_deg"] = str(error)

    return {
        "frame": angle_row["frame"],
        "time_seconds": angle_row["time_seconds"],
        "knee_angle_deg": knee,
        "torso_tilt_deg": torso,
        "pose_status": pose_status,
        "tracking_status": pose_row.get("tracking_status"),
        "unavailable": errors,
    }


def bottom_measurement(pose, side, sample):
    result = {
        "frame": sample["frame"],
        "time_seconds": sample["time_seconds"],
        "knee_angle_deg": sample["knee_angle_deg"],
        "hip_above_knee_pixels": None,
        "projected_thigh_length_pixels": None,
        "hip_above_knee_in_thigh_lengths": None,
        "thigh_above_horizontal_deg": None,
        "unavailable": dict(sample["unavailable"]),
    }
    try:
        if pose["status"] in FRAME_FAILURES:
            raise ValueError(pose["status"])
        hip = joint_point(pose["joints"], f"{side}_hip")
        knee = joint_point(pose["joints"], f"{side}_knee")
        dx, dy = knee[0] - hip[0], knee[1] - hip[1]
        length = math.hypot(dx, dy)
        if length == 0:
            raise ValueError("coincident_hip_and_knee")
    except ValueError as error:
        result["unavailable"]["depth_geometry"] = str(error)
        return result

    return {
        **result,
        "hip_above_knee_pixels": round(dy, 3),
        "projected_thigh_length_pixels": round(length, 3),
        "hip_above_knee_in_thigh_lengths": round(dy / length, 4),
        "thigh_above_horizontal_deg": round(math.degrees(math.atan2(dy, abs(dx))), 3),
    }


def normalize_phase(samples, max_gap_seconds, steps=PHASE_STEPS):
    """Sample a phase on a 0..1 time grid without filling unreliable gaps."""
    if len(samples) < 2:
        return {"samples": [], "unavailable_reason": "phase_has_no_duration"}
    times = [sample["time_seconds"] for sample in samples]
    duration = times[-1] - times[0]
    normalized = []
    for index in range(steps + 1):
        fraction = index / steps
        time = times[-1] if index == steps else times[0] + duration * fraction
        next_index = bisect_left(times, time - 1e-9)
        if next_index < len(times) and math.isclose(times[next_index], time, rel_tol=0, abs_tol=1e-9):
            values = {key: samples[next_index][key] for key in SIGNALS}
        else:
            before, after = samples[next_index - 1], samples[next_index]
            gap = after["time_seconds"] - before["time_seconds"]
            weight = (time - before["time_seconds"]) / gap
            values = {}
            for key in SIGNALS:
                left, right = before[key], after[key]
                if left is None or right is None or gap > max_gap_seconds:
                    values[key] = None
                elif key == "torso_tilt_deg":
                    delta = (right - left + 180) % 360 - 180
                    values[key] = round((left + weight * delta + 180) % 360 - 180, 3)
                else:
                    values[key] = round(left + weight * (right - left), 3)
        normalized.append({"phase_fraction": fraction, **values})
    return {"samples": normalized, "unavailable_reason": None}


def repetition_profile(rep, side, knees, angles, poses, frame_index, max_gap_seconds):
    start, bottom, end = (
        frame_index[rep[key]] for key in ("start_seconds", "deepest_seconds", "completed_seconds")
    )
    if not start <= bottom <= end or start == end:
        raise ValueError("Repetition timestamps must be ordered and span more than one frame.")

    samples = [
        selected_angles(angles[i], poses[i], knees[i][2][side], side)
        for i in range(start, end + 1)
    ]
    bottom_offset = bottom - start
    deepest = samples[bottom_offset]
    knee = deepest["knee_angle_deg"]
    if knee is not None and not math.isclose(knee, rep["min_knee_angle_deg"]):
        raise ValueError("Lowest-point knee angle differs from the repetition report.")

    usable = sum(not sample["unavailable"] for sample in samples)
    return {
        "start_seconds": rep["start_seconds"],
        "deepest_seconds": rep["deepest_seconds"],
        "completed_seconds": rep["completed_seconds"],
        "descent_seconds": round(rep["deepest_seconds"] - rep["start_seconds"], 6),
        "ascent_to_confirmed_stand_seconds": round(rep["completed_seconds"] - rep["deepest_seconds"], 6),
        "coverage": {
            "total_frames": len(samples),
            "frames_with_both_angles": usable,
            "analyzable_ratio": round(usable / len(samples), 6),
            "knee_angle_ratio": round(sum(row["knee_angle_deg"] is not None for row in samples) / len(samples), 6),
            "torso_tilt_ratio": round(sum(row["torso_tilt_deg"] is not None for row in samples) / len(samples), 6),
        },
        "bottom_measurements": bottom_measurement(poses[bottom], side, deepest),
        "frame_samples": samples,
        "normalized_phases": {
            "descent": normalize_phase(samples[:bottom_offset + 1], max_gap_seconds),
            "ascent": normalize_phase(samples[bottom_offset:], max_gap_seconds),
        },
    }


def build_profile(angles, poses, report):
    knees = aligned_samples(angles, poses)
    side = report["selected_side"]
    repetitions = report["repetitions"]
    if report["total_repetitions"] != len(repetitions) or (repetitions and side not in SIDES):
        raise ValueError("Repetition count or selected side is invalid.")
    frame_index = {time: index for index, (time, _, _) in enumerate(knees)}
    max_gap = report.get("parameters", {}).get("max_gap_seconds", Settings().max_gap_seconds)
    if not math.isfinite(max_gap) or max_gap <= 0:
        raise ValueError("The repetition report has an invalid max_gap_seconds.")

    return {
        "exercise": "squat",
        "selected_side": side,
        "completed_repetitions": len(repetitions),
        "initial_bent_motion_excluded": report["initial_bent_motion_excluded"],
        "incomplete_motions": report["incomplete_motions"],
        "unavailable_reason": None if repetitions else "no_completed_repetitions",
        "measurement_definitions": {
            "coordinate_system": "image_pixels_x_right_y_down",
            "torso_tilt": "Relative to image up, positive toward image right.",
            "depth_sign": "Positive height and thigh angle indicate hip above knee in the image.",
            "lowest_point": "Minimum selected knee angle from the repetition report; 2D proxy.",
            "ascent_time": "Lowest point to confirmed standing, including the standing confirmation window.",
            "analyzable_ratio": "Fraction of original repetition frames with both selected-side angles.",
            "normalization_steps_per_phase": PHASE_STEPS,
            "max_interpolation_gap_seconds": max_gap,
        },
        "repetitions": [
            repetition_profile(rep, side, knees, angles, poses, frame_index, max_gap)
            for rep in repetitions
        ],
    }


def attach_attempt_profiles(profile, angles, poses, report, basic, source):
    alignment = basic_manifest(angles, report, basic, source)
    if basic["attempt_alignment"] != alignment:
        raise ValueError("Basic score attempt manifest differs from the repetition report.")
    side = profile["selected_side"]
    knees = aligned_samples(angles, poses)
    frame_index = {time: index for index, (time, _, _) in enumerate(knees)}
    max_gap = profile["measurement_definitions"]["max_interpolation_gap_seconds"]
    rows = []
    completed = 0
    for attempt in alignment["attempts"]:
        row = {key: attempt[key] for key in ("id", "kind")}
        if attempt["kind"] == "completed":
            completed += 1
            row["completed_repetition"] = completed
        else:
            try:
                row["profile"] = repetition_profile(
                    {**attempt, "start_seconds": attempt["scoring_descent_start_seconds"]},
                    side, knees, angles, poses, frame_index, max_gap,
                )
            except (KeyError, TypeError, ValueError) as error:
                row["profile_error"] = f"invalid_attempt_profile: {error}"
        rows.append(row)
    if completed != report["total_repetitions"]:
        raise ValueError("Completed repetition count differs from the attempt manifest.")
    profile["attempt_alignment"] = {"source": source, "attempts": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("angles_jsonl", type=Path)
    parser.add_argument("pose_jsonl", type=Path)
    parser.add_argument("repetitions_json", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--basic-score", type=Path)
    parser.add_argument("--facing-input", type=Path, help="Optional facing JSON from pose extraction")
    args = parser.parse_args()
    try:
        if args.output.suffix.lower() != ".json" or args.output.exists():
            raise ValueError("Choose a new .json output path.")
        report = json.loads(args.repetitions_json.read_text(encoding="utf-8-sig"))
        angles, poses = load_jsonl(args.angles_jsonl), load_jsonl(args.pose_jsonl)
        profile = build_profile(angles, poses, report)
        if args.facing_input is not None:
            facing_data = json.loads(args.facing_input.read_text(encoding="utf-8-sig"))
            if (not isinstance(facing_data, dict) or "facing" not in facing_data
                    or facing_data["facing"] not in (*SIDES, None)):
                raise ValueError("Facing JSON must contain a facing value of left, right, or null.")
            profile["facing"] = facing_data["facing"]
        if args.basic_score:
            basic = json.loads(args.basic_score.read_bytes())
            attach_attempt_profiles(profile, angles, poses, report, basic,
                                    str(args.repetitions_json.resolve()))
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("x", encoding="utf-8") as output:
            json.dump(profile, output, indent=2, allow_nan=False)
            output.write("\n")
    except (OSError, ValueError, TypeError, KeyError) as error:
        parser.exit(1, f"Error: {error}\n")
    print(f"Completed repetitions: {profile['completed_repetitions']} | Profile: {args.output}")


if __name__ == "__main__":
    main()
