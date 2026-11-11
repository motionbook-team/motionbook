"""Score completed squat repetitions and evaluable shallow attempts using provisional 2D MotionBook heuristics."""

import argparse
from dataclasses import asdict, dataclass
import json
import math
from pathlib import Path
from statistics import fmean, median

import numpy as np

from analyze_angles import FRAME_FAILURES, JOINT_CONFIDENCE, joint_point
from attempt_alignment import basic_manifest
from count_reps import SIDES, Settings as RepetitionSettings, aligned_samples, load_jsonl


MAX_POINTS = {"depth": 30, "torso_stability": 25, "completion": 25, "movement_control": 20}


@dataclass(frozen=True)
class ScoringSettings:
    parallel_tolerance_deg: float = 8
    shallow_zero_deg: float = 45
    knee_support_deg: float = 120
    knee_zero_deg: float = 150
    torso_roughness_free_deg: float = 2
    torso_roughness_zero_deg: float = 9
    knee_roughness_free_deg: float = 3
    knee_roughness_zero_deg: float = 12
    reversal_free: float = 0.03
    reversal_zero: float = 0.28
    control_roughness_weight: float = 0.65
    min_coverage: float = 0.8
    max_gap_seconds: float = 0.25
    min_phase_samples: int = 5
    normalized_phase_steps: int = 20
    feedback_good_fraction: float = 0.9

    def validate(self):
        pairs = (
            (self.parallel_tolerance_deg, self.shallow_zero_deg, 90),
            (self.knee_support_deg, self.knee_zero_deg, 180),
            (self.torso_roughness_free_deg, self.torso_roughness_zero_deg, 180),
            (self.knee_roughness_free_deg, self.knee_roughness_zero_deg, 180),
            (self.reversal_free, self.reversal_zero, 1),
        )
        if any(not 0 <= free < zero <= limit for free, zero, limit in pairs):
            raise ValueError("Each penalty threshold pair must be ordered and within range.")
        if not (
            0 < self.min_coverage <= 1
            and 0 <= self.control_roughness_weight <= 1
            and 0 < self.feedback_good_fraction <= 1
            and math.isfinite(self.max_gap_seconds)
            and self.max_gap_seconds > 0
        ):
            raise ValueError("Invalid coverage, weight, feedback fraction or gap setting.")
        if (
            type(self.min_phase_samples) is not int or self.min_phase_samples < 3
            or type(self.normalized_phase_steps) is not int or self.normalized_phase_steps < 3
        ):
            raise ValueError("Phase sample and step settings must be integers >= 3.")


def retained_fraction(value, free, zero):
    return 1 - min(1, max(0, (value - free) / (zero - free)))


def item(name, fraction=None, evidence=None, reason=None):
    maximum = MAX_POINTS[name]
    return {
        "score": round(maximum * fraction, 3) if fraction is not None else None,
        "max_score": maximum,
        "evidence": evidence,
        "unavailable_reason": reason,
    }


def depth_score(pose, side, knee_deg, settings):
    try:
        if pose["status"] in FRAME_FAILURES:
            raise ValueError(pose["status"])
        hip = joint_point(pose["joints"], f"{side}_hip")
        knee = joint_point(pose["joints"], f"{side}_knee")
        dx, dy = knee[0] - hip[0], knee[1] - hip[1]
        thigh_length = math.hypot(dx, dy)
        if thigh_length == 0:
            raise ValueError("coincident_hip_and_knee")
        if knee_deg is None:
            raise ValueError("knee_angle_unavailable")
    except ValueError as error:
        return item("depth", reason=str(error))

    # Positive means the hip is above the knee in image coordinates (y down).
    height_ratio = dy / thigh_length
    thigh_above_horizontal = math.degrees(math.atan2(dy, abs(dx)))
    tolerance = settings.parallel_tolerance_deg
    zero = settings.shallow_zero_deg
    angle_fraction = retained_fraction(thigh_above_horizontal, tolerance, zero)
    height_fraction = retained_fraction(
        height_ratio, math.sin(math.radians(tolerance)), math.sin(math.radians(zero))
    )
    # Height ratio and thigh angle describe the same projection: use the stricter
    # estimate once. Knee flexion is a supporting check, with no bonus for depth.
    projected_depth = min(angle_fraction, height_fraction)
    knee_support = retained_fraction(knee_deg, settings.knee_support_deg, settings.knee_zero_deg)
    return item("depth", min(projected_depth, knee_support), {
        "time_seconds": pose["time_seconds"],
        "hip_above_knee_pixels": round(dy, 3),
        "projected_thigh_length_pixels": round(thigh_length, 3),
        "hip_above_knee_in_thigh_lengths": round(height_ratio, 4),
        "thigh_above_horizontal_deg": round(thigh_above_horizontal, 3),
        "knee_angle_deg": knee_deg,
        "projected_depth_fraction": round(projected_depth, 4),
        "knee_support_fraction": round(knee_support, 4),
        "parallel_depth_reached_estimate": projected_depth == 1 and knee_support == 1,
    })


def torso_sample(angle, pose, side):
    value = angle.get(f"{side}_torso_tilt_deg")
    if value is None or not math.isfinite(value) or pose["status"] in FRAME_FAILURES:
        return None
    try:
        joint_point(pose["joints"], f"{side}_hip")
        joint_point(pose["joints"], f"{side}_shoulder")
    except ValueError:
        return None
    return value


def phase_profile(times, values, settings):
    valid = [(time, value) for time, value in zip(times, values, strict=True) if value is not None]
    coverage = len(valid) / len(times)
    if len(valid) < settings.min_phase_samples or coverage < settings.min_coverage:
        raise ValueError("insufficient_reliable_phase_samples")
    if valid[0][0] != times[0] or valid[-1][0] != times[-1]:
        raise ValueError("phase_endpoint_unavailable")
    valid_times, raw = zip(*valid, strict=True)
    if max(np.diff(valid_times)) > settings.max_gap_seconds:
        raise ValueError("tracking_gap_in_phase")

    # Unwrap signed angles, interpolate short gaps on a fixed phase grid, then
    # use a three-point median to suppress isolated pose spikes.
    unwrapped = np.rad2deg(np.unwrap(np.deg2rad(raw)))
    grid = np.linspace(times[0], times[-1], settings.normalized_phase_steps + 1)
    values = np.interp(grid, valid_times, unwrapped)
    smooth = [values[0]]
    smooth.extend(median(values[i - 1:i + 2]) for i in range(1, len(values) - 1))
    smooth.append(values[-1])
    changes = np.diff(smooth)
    roughness = math.sqrt(fmean(np.diff(changes) ** 2))
    return changes, roughness, coverage


def motion_score(name, times, values, bottom, settings):
    try:
        down = phase_profile(times[:bottom + 1], values[:bottom + 1], settings)
        up = phase_profile(times[bottom:], values[bottom:], settings)
    except ValueError as error:
        return item(name, reason=str(error))

    roughness = max(down[1], up[1])
    evidence = {
        "roughness_deg": round(roughness, 4),
        "descent_coverage": round(down[2], 4),
        "ascent_coverage": round(up[2], 4),
    }
    if name == "torso_stability":
        return item(name, retained_fraction(
            roughness, settings.torso_roughness_free_deg, settings.torso_roughness_zero_deg
        ), evidence)

    travel = sum(abs(down[0])) + sum(abs(up[0]))
    if travel == 0:
        return item(name, reason="no_measurable_knee_motion")
    reversed_travel = sum(max(0, change) for change in down[0])
    reversed_travel += sum(max(0, -change) for change in up[0])
    reversal = reversed_travel / travel
    evidence["reversal_fraction"] = round(reversal, 4)
    smoothness = retained_fraction(
        roughness, settings.knee_roughness_free_deg, settings.knee_roughness_zero_deg
    )
    direction = retained_fraction(reversal, settings.reversal_free, settings.reversal_zero)
    weight = settings.control_roughness_weight
    return item(name, weight * smoothness + (1 - weight) * direction, evidence)


def recover_descent_start(start, samples, angles, poses, side, previous_end, max_gap_seconds):
    """Walk backward through measured flexion directly preceding the descent trigger."""
    max_lookback_seconds = 0.5
    min_frame_drop_deg = 1.0
    min_total_drop_deg = 5.0
    trigger_time, _, trigger_knees = samples[start]
    if trigger_knees[side] is None or torso_sample(angles[start], poses[start], side) is None:
        return start

    earliest = start
    for index in range(start - 1, -1, -1):
        time, _, knees = samples[index]
        next_time, _, next_knees = samples[index + 1]
        if (
            (previous_end is not None and time <= previous_end)
            or trigger_time - time > max_lookback_seconds
            or next_time - time > max_gap_seconds
            or angles[index + 1]["frame"] != angles[index]["frame"] + 1
            or knees[side] is None
            or torso_sample(angles[index], poses[index], side) is None
            or knees[side][0] - next_knees[side][0] < min_frame_drop_deg
        ):
            break
        earliest = index

    total_drop = samples[earliest][2][side][0] - trigger_knees[side][0]
    return earliest if total_drop >= min_total_drop_deg else start


def score_repetition(rep, side, samples, angles, poses, time_index, settings,
                     *, shallow_standing_deg=None, previous_attempt_end=None):
    end_key = "completed_seconds" if shallow_standing_deg is None else "end_seconds"
    start, bottom, end = (
        time_index[rep[key]] for key in ("start_seconds", "deepest_seconds", end_key)
    )
    if not (start <= bottom <= end and start < end):
        raise ValueError("Repetition timestamps must be ordered within the input frames.")

    scoring_start = start
    if shallow_standing_deg is not None and bottom - start + 1 < settings.min_phase_samples:
        scoring_start = recover_descent_start(
            start, samples, angles, poses, side, previous_attempt_end, settings.max_gap_seconds,
        )
    knees = [knees[side][0] if knees[side] is not None else None
             for _, _, knees in samples[scoring_start:end + 1]]
    times = [row["time_seconds"] for row in angles[scoring_start:end + 1]]
    torso = [torso_sample(angle, pose, side) for angle, pose in zip(
        angles[scoring_start:end + 1], poses[scoring_start:end + 1], strict=True
    )]
    bottom_offset = bottom - scoring_start
    knee_at_bottom = knees[bottom_offset]
    if knee_at_bottom is not None and not math.isclose(knee_at_bottom, rep["min_knee_angle_deg"]):
        raise ValueError("The selected knee at the lowest point does not match the repetition file.")
    if shallow_standing_deg is None:
        completion = item("completion", 1, {
            "source": "count_reps.confirmed_standing_bottom_standing",
            "start_seconds": times[0],
            "completed_seconds": times[-1],
        })
    elif (
        rep["standing_knee_angle_deg"] >= shallow_standing_deg
        and all(angle is not None for angle in (knees[start - scoring_start], knee_at_bottom, knees[-1]))
        and rep["standing_knee_angle_deg"] > knee_at_bottom
        and knees[-1] >= shallow_standing_deg
        and knees[-1] > knee_at_bottom
    ):
        completion = item("completion", 1, {
            "source": "count_reps.confirmed_shallow_attempt",
            "standing_knee_angle_deg": rep["standing_knee_angle_deg"],
            "start_seconds": angles[start]["time_seconds"],
            "end_seconds": times[-1],
            "end_knee_angle_deg": knees[-1],
        })
    else:
        completion = item("completion", reason="standing_return_or_motion_unverified")

    items = {
        "depth": depth_score(poses[bottom], side, knee_at_bottom, settings),
        "torso_stability": motion_score("torso_stability", times, torso, bottom_offset, settings),
        "completion": completion,
        "movement_control": motion_score("movement_control", times, knees, bottom_offset, settings),
    }
    unavailable = {key: value["unavailable_reason"] for key, value in items.items()
                   if value["score"] is None}
    descent_window = {}
    if shallow_standing_deg is not None:
        descent_window = {
            "scoring_descent_start_seconds": times[0],
            "recovered_descent_frames": start - scoring_start,
        }
    return {
        **rep,
        **descent_window,
        "items": items,
        "total_score": None if unavailable else round(sum(value["score"] for value in items.values()), 3),
        "unavailable_items": unavailable,
    }


def feedback_for(repetitions, settings):
    feedback = {"good": [], "improve": [], "tip": []}
    messages = {
        "depth": (
            "영상에서 목표로 설정한 평행 깊이에 도달했어요.",
            "영상에서 설정한 평행 깊이 또는 무릎 굽힘 조건에 미치지 않았어요.",
            "측면 영상에서 가장 낮은 구간의 허벅지 기울기를 확인해 보세요.",
        ),
        "torso_stability": (
            "상체 기울기가 동작 중 비교적 일정한 흐름으로 변했어요.",
            "상체 기울기가 갑자기 바뀌는 구간이 관찰됐어요.",
            "상체의 기울기가 갑자기 바뀌지 않도록 내려가고 올라오는 흐름을 이어 보세요.",
        ),
        "completion": ("서 있는 자세로 시작해 내려갔다가 다시 서는 동작이 확인됐어요.", None, None),
        "movement_control": (
            "무릎 각도가 내려갈 때와 올라올 때 비교적 연속적으로 변했어요.",
            "하강 또는 상승 중 무릎 각도 변화가 불규칙한 구간이 관찰됐어요.",
            "내려갈 때와 올라올 때 무릎 움직임이 갑자기 바뀌지 않도록 해 보세요.",
        ),
    }
    for index, rep in enumerate(repetitions, start=1):
        for name, (positive, improve, tip) in messages.items():
            result = rep["items"][name]
            if result["score"] is None:
                continue
            good = result["score"] >= result["max_score"] * settings.feedback_good_fraction
            if name == "depth":
                evidence = result["evidence"]
                good = evidence["parallel_depth_reached_estimate"]
                if evidence["projected_depth_fraction"] < 1:
                    improve = "가장 낮은 구간에서도 허벅지가 목표 수평 범위보다 위에 있었어요."
                elif evidence["knee_support_fraction"] < 1:
                    improve = "허벅지 높이는 목표 범위였지만, 무릎 굽힘은 설정한 보조 기준에 미치지 않았어요."
            if good:
                feedback["good"].append(f"{index}회차 · {positive}")
            elif improve:
                feedback["improve"].append(f"{index}회차 · {improve}")
                if tip not in feedback["tip"]:
                    feedback["tip"].append(tip)
    return feedback


def score_shallow_attempts(report, side, samples, angles, poses, time_index, settings):
    shallow, excluded = [], []
    starts = {rep["start_seconds"] for rep in report["repetitions"]}
    standing_deg = report.get("parameters", {}).get("standing_deg", RepetitionSettings().standing_deg)
    attempts = report.get("attempt_detection", {}).get("attempts", [])
    previous_windows = [
        (rep["start_seconds"], rep["completed_seconds"]) for rep in report["repetitions"]
    ]
    previous_windows.extend(
        (attempt["start_seconds"], attempt["last_observed_seconds"])
        for attempt in attempts
        if attempt.get("start_seconds") is not None and attempt.get("last_observed_seconds") is not None
    )
    for attempt in attempts:
        status = attempt.get("status")
        if status == "completed":
            continue  # These are scored through the existing repetition records.
        if status != "shallow":
            excluded.append({**attempt, "exclusion_reason": attempt.get("reason") or "attempt_not_confirmed"})
            continue

        try:
            start = attempt["start_seconds"]
            if start in starts:
                raise ValueError("duplicate_attempt_start")
            if side not in SIDES:
                raise ValueError("selected_side_unavailable")
            starts.add(start)
            previous_end = max(
                (end for prior_start, end in previous_windows if prior_start < start),
                default=None,
            )
            scored = score_repetition(
                attempt, side, samples, angles, poses, time_index, settings,
                shallow_standing_deg=standing_deg, previous_attempt_end=previous_end,
            )
        except (KeyError, TypeError, ValueError) as error:
            excluded.append({**attempt, "exclusion_reason": f"invalid_attempt_data: {error}"})
            continue
        shallow.append(scored)
    return shallow, excluded


def score_video(angles, poses, report, settings):
    settings.validate()
    samples = aligned_samples(angles, poses)
    side = report["selected_side"]
    repetitions = report["repetitions"]
    if report["total_repetitions"] != len(repetitions) or (repetitions and side not in SIDES):
        raise ValueError("Repetition count or selected side is invalid.")
    time_index = {time: index for index, (time, _, _) in enumerate(samples)}
    scored = [
        score_repetition(rep, side, samples, angles, poses, time_index, settings)
        for rep in repetitions
    ]
    graded = [rep for rep in scored if rep["total_score"] is not None]
    shallow, excluded = score_shallow_attempts(report, side, samples, angles, poses, time_index, settings)
    graded_shallow = [attempt for attempt in shallow if attempt["total_score"] is not None]
    graded_attempts = graded + graded_shallow
    feedback_attempts = sorted(scored + shallow, key=lambda attempt: attempt["start_seconds"])
    return {
        "exercise": "squat",
        "selected_side": side,
        "completed_repetitions": len(scored),
        "graded_repetitions": len(graded),
        "initial_bent_motion_excluded": report["initial_bent_motion_excluded"],
        "incomplete_motions": report["incomplete_motions"],
        "repetitions": scored,
        "shallow_attempts": shallow,
        "excluded_attempts": excluded,
        "graded_shallow_attempts": len(graded_shallow),
        "graded_attempts": len(graded_attempts),
        "average_score": round(fmean(rep["total_score"] for rep in graded_attempts), 3)
        if graded_attempts else None,
        "unavailable_reason": None if graded_attempts else (
            "no_fully_evaluable_attempts" if shallow else
            "no_fully_evaluable_repetitions" if scored else "no_completed_repetitions"
        ),
        "max_score": sum(MAX_POINTS.values()),
        "feedback": feedback_for(feedback_attempts, settings),
        "scoring_settings": {**asdict(settings), "item_max_scores": MAX_POINTS,
                             "min_joint_confidence": JOINT_CONFIDENCE},
        "measurement_note": "Provisional 2D estimates; image y increases downwards. "
                            "Positive hip-above-knee means the hip is higher in the image.",
        "scoring_note": "MotionBook experimental heuristics. The basic video average includes fully "
                        "evaluable completed repetitions and shallow attempts. Expert comparison "
                        "uses completed repetitions only.",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("angles_jsonl", type=Path)
    parser.add_argument("pose_jsonl", type=Path)
    parser.add_argument("repetitions_json", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--settings", type=Path, help="Optional JSON overrides for ScoringSettings")
    parser.add_argument("--align-attempts", action="store_true")
    args = parser.parse_args()
    try:
        if args.output.suffix.lower() != ".json" or args.output.exists():
            raise ValueError("Choose a new .json output path.")
        overrides = json.loads(args.settings.read_text(encoding="utf-8-sig")) if args.settings else {}
        report = json.loads(args.repetitions_json.read_text(encoding="utf-8-sig"))
        angles = load_jsonl(args.angles_jsonl)
        result = score_video(angles, load_jsonl(args.pose_jsonl), report, ScoringSettings(**overrides))
        if args.align_attempts:
            result["attempt_alignment"] = basic_manifest(angles, report, result, str(args.repetitions_json.resolve()))
            result["scoring_note"] = "MotionBook experimental heuristics. The basic video average includes fully evaluable completed repetitions and shallow attempts."
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("x", encoding="utf-8") as output:
            json.dump(result, output, ensure_ascii=False, indent=2, allow_nan=False)
            output.write("\n")
    except (OSError, ValueError, TypeError, KeyError) as error:
        parser.exit(1, f"Error: {error}\n")
    print(f"Scored attempts: {result['graded_attempts']} | Average: {result['average_score']}")


if __name__ == "__main__":
    main()
