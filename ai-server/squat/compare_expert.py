"""Compare completed squat profiles using experimental similarity metrics."""

import argparse
from dataclasses import asdict, dataclass
import json
import math
from pathlib import Path
from statistics import fmean

from build_reference_profile import PHASE_STEPS
from count_reps import SIDES


PHASES = ("descent", "ascent")
METRICS = ("knee_angle", "torso_tilt", "depth", "timing")


@dataclass(frozen=True)
class Settings:
    knee_weight: float = 0.35
    torso_weight: float = 0.30
    depth_weight: float = 0.25
    timing_weight: float = 0.10
    knee_error_at_zero_deg: float = 45
    torso_error_at_zero_deg: float = 35
    depth_error_at_zero_thigh_lengths: float = 0.6
    timing_error_at_zero_fraction: float = 0.75
    min_coverage: float = 0.75
    min_raw_samples_per_phase: int = 5
    min_repetition_ratio: float = 0.75

    @property
    def weights(self):
        return dict(zip(METRICS, (self.knee_weight, self.torso_weight,
                                  self.depth_weight, self.timing_weight), strict=True))

    @property
    def tolerances(self):
        return dict(zip(METRICS, (self.knee_error_at_zero_deg, self.torso_error_at_zero_deg,
                                  self.depth_error_at_zero_thigh_lengths,
                                  self.timing_error_at_zero_fraction), strict=True))

    def validate(self):
        if not all(math.isfinite(weight) and weight > 0 for weight in self.weights.values()):
            raise ValueError("Weights must be positive finite numbers.")
        if not math.isclose(sum(self.weights.values()), 1):
            raise ValueError("Weights must add up to 1.")
        if not all(math.isfinite(limit) and limit > 0 for limit in self.tolerances.values()):
            raise ValueError("Error limits must be positive finite numbers.")
        if not 0 < self.min_coverage <= 1 or not 0 < self.min_repetition_ratio <= 1:
            raise ValueError("Coverage ratios must be greater than 0 and at most 1.")
        if type(self.min_raw_samples_per_phase) is not int or self.min_raw_samples_per_phase < 2:
            raise ValueError("Minimum raw samples per phase must be an integer >= 2.")


def in_range(value, lower, upper):
    return type(value) in (int, float) and math.isfinite(value) and lower <= value <= upper


def read_profile(profile):
    if profile["exercise"] != "squat":
        raise ValueError("exercise_must_be_squat")
    definitions = profile["measurement_definitions"]
    if (
        definitions["coordinate_system"] != "image_pixels_x_right_y_down"
        or definitions["normalization_steps_per_phase"] != PHASE_STEPS
    ):
        raise ValueError("unsupported_measurement_definitions")
    repetitions = profile["repetitions"]
    count = profile["completed_repetitions"]
    if not isinstance(repetitions, list) or type(count) is not int or count != len(repetitions):
        raise ValueError("invalid_completed_repetition_count")
    if repetitions and profile["selected_side"] not in SIDES:
        raise ValueError("invalid_selected_side")
    return repetitions


def read_curve(rep, signal, ratio_field, lower, settings):
    if not in_range(rep["coverage"][ratio_field], settings.min_coverage, 1):
        raise ValueError("insufficient_original_frame_coverage")

    start, bottom, end = (
        rep[key] for key in ("start_seconds", "deepest_seconds", "completed_seconds")
    )
    if not (0 <= start < bottom < end and math.isfinite(end)):
        raise ValueError("invalid_repetition_timestamps")

    curves = {}
    for phase, (first, last) in zip(PHASES, ((start, bottom), (bottom, end)), strict=True):
        raw_times = {
            row["time_seconds"] for row in rep["frame_samples"]
            if first <= row["time_seconds"] <= last and in_range(row[signal], lower, 180)
        }
        if len(raw_times) < settings.min_raw_samples_per_phase:
            raise ValueError(f"{phase}: insufficient_original_samples")

        samples = rep["normalized_phases"][phase]["samples"]
        if len(samples) != PHASE_STEPS + 1:
            raise ValueError(f"{phase}: invalid_normalized_sample_count")
        values = []
        for index, row in enumerate(samples):
            fraction = row["phase_fraction"]
            if not in_range(fraction, 0, 1) or not math.isclose(fraction, index / PHASE_STEPS):
                raise ValueError(f"{phase}: invalid_phase_grid")
            angle = row[signal]
            if angle is not None and not in_range(angle, lower, 180):
                raise ValueError(f"{phase}: invalid_angle")
            values.append(angle)
        curves[phase] = values
    return curves


def read_depth(rep):
    value = rep["bottom_measurements"]["hip_above_knee_in_thigh_lengths"]
    if not in_range(value, -1, 1):
        raise ValueError("normalized_depth_unavailable")
    return value


def read_timing(rep):
    times = {
        "descent": rep["descent_seconds"],
        "ascent": rep["ascent_to_confirmed_stand_seconds"],
    }
    if not all(in_range(value, 0, math.inf) and value > 0 for value in times.values()):
        raise ValueError("phase_duration_unavailable")
    return times


def prepare(rep, settings):
    values, reasons = {}, {}
    readers = {
        "knee_angle": lambda: read_curve(rep, "knee_angle_deg", "knee_angle_ratio", 0, settings),
        "torso_tilt": lambda: read_curve(rep, "torso_tilt_deg", "torso_tilt_ratio", -180, settings),
        "depth": lambda: read_depth(rep),
        "timing": lambda: read_timing(rep),
    }
    for metric, read in readers.items():
        try:
            value = read()
            if metric in ("knee_angle", "torso_tilt"):
                for phase, samples in value.items():
                    if sum(angle is not None for angle in samples) / len(samples) < settings.min_coverage:
                        raise ValueError(f"{phase}: insufficient_normalized_coverage")
            values[metric] = value
        except KeyError as error:
            reasons[metric] = f"missing_field: {error.args[0]}"
        except (ValueError, TypeError) as error:
            reasons[metric] = str(error)
    return values, reasons


def metric_result(error, limit, ratio=1, **details):
    return {
        "score": None if error is None else round(100 * max(0, 1 - error / limit), 6),
        "valid": error is not None,
        "used_ratio": round(ratio, 6),
        "error": error,
        **details,
    }


def curve_result(expert, user, metric, sign, settings):
    phases = {}
    for phase in PHASES:
        errors = []
        for ref, measured in zip(expert[phase], user[phase], strict=True):
            if ref is None or measured is None:
                continue
            difference = abs(ref - measured)
            if metric == "torso_tilt":
                difference = abs((ref - measured * sign + 180) % 360 - 180)
            errors.append(difference)
        ratio = len(errors) / len(expert[phase])
        phases[phase] = {
            "paired_samples": len(errors),
            "used_ratio": round(ratio, 6),
            "mean_absolute_error_deg": fmean(errors) if errors else None,
        }
    ratio = sum(data["paired_samples"] for data in phases.values()) / (2 * (PHASE_STEPS + 1))
    valid = all(data["paired_samples"] / (PHASE_STEPS + 1) >= settings.min_coverage
                for data in phases.values())
    error = fmean(data["mean_absolute_error_deg"] for data in phases.values()) if valid else None
    return metric_result(error, settings.tolerances[metric], ratio, phases=phases,
                         reason=None if valid else "insufficient_paired_phase_coverage")


def compare_pair(expert, user, user_reasons, sign, settings):
    items = {}
    for metric in METRICS:
        limit = settings.tolerances[metric]
        if metric in user_reasons:
            items[metric] = metric_result(None, limit, 0, reason=user_reasons[metric])
        elif metric in ("knee_angle", "torso_tilt"):
            items[metric] = curve_result(expert[metric], user[metric], metric, sign, settings)
        elif metric == "depth":
            items[metric] = metric_result(abs(expert[metric] - user[metric]), limit)
        else:
            differences = {
                phase: abs(expert[metric][phase] - user[metric][phase])
                / max(expert[metric][phase], user[metric][phase])
                for phase in PHASES
            }
            items[metric] = metric_result(fmean(differences.values()), limit, phases=differences)
    return items


def compare_repetition(user_rep, references, sign, settings):
    user, reasons = prepare(user_rep, settings)
    pairs = []
    for index, expert in references:
        items = compare_pair(expert, user, reasons, sign, settings)
        pairs.append({
            "expert_repetition": index,
            "comparable": all(item["valid"] for item in items.values()),
            "items": items,
        })
    comparable = [pair for pair in pairs if pair["comparable"]]
    ratio = len(comparable) / len(references)
    valid = ratio >= settings.min_repetition_ratio
    items = {}
    for metric in METRICS:
        observed = [pair["items"][metric] for pair in comparable]
        items[metric] = {
            "score": round(fmean(item["score"] for item in observed), 6) if valid else None,
            "valid": valid,
            "mean_used_ratio": round(fmean(item["used_ratio"] for item in observed), 6)
            if observed else None,
        }
    return {
        "status": "comparable" if valid else "not_comparable",
        "reason": None if valid else "insufficient_comparable_expert_pairs",
        "items": items,
        "similarity_score": round(sum(items[key]["score"] * weight
                                      for key, weight in settings.weights.items()), 6) if valid else None,
        "comparable_expert_ratio": round(ratio, 6),
        "pairs": pairs,
    }


def empty_result(settings):
    return {
        "exercise": "squat",
        "status": "not_comparable",
        "reason": None,
        "expert_completed_repetitions": None,
        "user_completed_repetitions": None,
        "expert_eligible_repetitions": 0,
        "expert_exclusions": [],
        "comparable_user_repetitions": 0,
        "repetitions": [],
        "average_similarity_score": None,
        "comparison_method": "equal_mean_across_comparable_pairs_with_eligible_expert_repetitions",
        "settings": asdict(settings),
        "timing_note": "Ascent includes the standing confirmation window in both profiles.",
    }


def compare_profiles(expert, user, expert_facing=None, user_facing=None, settings=Settings()):
    settings.validate()
    result = empty_result(settings)
    profiles = {}
    for role, profile in (("expert", expert), ("user", user)):
        try:
            profiles[role] = read_profile(profile)
        except (KeyError, TypeError, ValueError) as error:
            result.update(reason=f"invalid_{role}_profile", detail=str(error))
            return result
        result[f"{role}_completed_repetitions"] = len(profiles[role])

    for role, reps in profiles.items():
        if not reps:
            result["reason"] = f"no_completed_{role}_repetitions"
            return result
    if expert_facing not in SIDES or user_facing not in SIDES:
        result["reason"] = "facing_direction_unconfirmed"
        return result

    sign = 1 if expert_facing == user_facing else -1
    result["orientation"] = {
        "expert_facing": expert_facing, "user_facing": user_facing,
        "user_torso_sign_multiplier": sign,
    }

    references = []
    for index, rep in enumerate(profiles["expert"], start=1):
        values, reasons = prepare(rep, settings)
        if reasons:
            result["expert_exclusions"].append({"expert_repetition": index, "reasons": reasons})
        else:
            references.append((index, values))
    result["expert_eligible_repetitions"] = len(references)
    if len(references) / len(profiles["expert"]) < settings.min_repetition_ratio:
        result["reason"] = "insufficient_eligible_expert_repetitions"
        return result

    result["repetitions"] = [
        {"user_repetition": index, **compare_repetition(rep, references, sign, settings)}
        for index, rep in enumerate(profiles["user"], start=1)
    ]
    scores = [rep["similarity_score"] for rep in result["repetitions"]
              if rep["similarity_score"] is not None]
    ratio = len(scores) / len(profiles["user"])
    result["comparable_user_repetitions"] = len(scores)
    result["comparable_user_ratio"] = round(ratio, 6)
    if ratio >= settings.min_repetition_ratio:
        result.update(status="comparable", average_similarity_score=round(fmean(scores), 6))
    else:
        result["reason"] = "insufficient_comparable_user_repetitions"
    return result


def compare_with_attempts(expert, user, expert_facing, user_facing, settings):
    result = compare_profiles(expert, user, expert_facing, user_facing, settings)
    alignment = user.get("attempt_alignment") if isinstance(user, dict) else None
    if alignment is None:
        return result

    attempts = alignment["attempts"]
    shallow = [row for row in attempts if "profile" in row]
    shallow_result = compare_profiles(
        expert, {**user, "repetitions": [row["profile"] for row in shallow],
                 "completed_repetitions": len(shallow)}, expert_facing, user_facing, settings,
    )
    shallow_scores = {
        shallow[row["user_repetition"] - 1]["id"]: row for row in shallow_result["repetitions"]
    }
    completed_scores = {row["user_repetition"]: row for row in result["repetitions"]}
    rows = []
    for attempt in attempts:
        if attempt["kind"] == "completed":
            comparison = completed_scores.get(attempt["completed_repetition"])
            reason = result["reason"]
        else:
            comparison = shallow_scores.get(attempt["id"])
            reason = attempt.get("profile_error") or shallow_result["reason"]
        rows.append({
            **(comparison or {"status": "not_comparable", "similarity_score": None, "reasons": [reason]}),
            "id": attempt["id"], "kind": attempt["kind"],
        })
    result["attempt_alignment"] = {"source": alignment["source"], "attempts": rows}
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("expert_json", type=Path)
    parser.add_argument("user_json", type=Path)
    parser.add_argument("--expert-facing", choices=SIDES, help="Confirmed direction in the image")
    parser.add_argument("--user-facing", choices=SIDES, help="Confirmed direction in the image")
    parser.add_argument("--settings", type=Path, help="Optional JSON overrides for Settings")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    def read_json(path):
        return json.loads(path.read_text(encoding="utf-8-sig"))

    try:
        if args.output.suffix.lower() != ".json" or args.output.exists():
            raise ValueError("Choose a new .json output path.")
        settings = Settings(**(read_json(args.settings) if args.settings else {}))
        settings.validate()
        profiles = {}
        for role, path in (("expert", args.expert_json), ("user", args.user_json)):
            try:
                profiles[role] = read_json(path)
            except (OSError, ValueError) as error:
                result = empty_result(settings)
                result.update(reason=f"invalid_{role}_input_file", detail=str(error))
                break
        else:
            result = compare_with_attempts(profiles["expert"], profiles["user"], args.expert_facing,
                                      args.user_facing, settings)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("x", encoding="utf-8") as output:
            json.dump(result, output, indent=2, allow_nan=False)
            output.write("\n")
    except (OSError, ValueError, TypeError, KeyError) as error:
        parser.exit(1, f"Error: {error}\n")
    print(f"{result['status']} | Similarity: {result['average_similarity_score']}")


if __name__ == "__main__":
    main()
