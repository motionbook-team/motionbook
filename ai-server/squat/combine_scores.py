"""Combine existing squat scores from the same analysis run after coverage checks."""

import argparse
import json
import math
from pathlib import Path
from statistics import fmean


BASIC_WEIGHT = 0.5
EXPERT_WEIGHT = 0.5
MIN_SUCCESS_RATIO = 0.8
# Use exact integer arithmetic for the fixed 4/5 threshold.
MIN_SUCCESS_NUMERATOR = 4
MIN_SUCCESS_DENOMINATOR = 5


def valid_score(value):
    return type(value) in (int, float) and 0 <= value <= 100 and math.isfinite(value)


def valid_count(value):
    return type(value) is int and value >= 0


def expert_rep_scores(rows, total):
    if not isinstance(rows, list) or len(rows) != total:
        raise ValueError("invalid_expert_repetition_list")

    scores = []
    seen = set()
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("invalid_expert_repetition")
        index = row.get("user_repetition")
        if not valid_count(index) or not 1 <= index <= total or index in seen:
            raise ValueError("invalid_or_duplicate_user_repetition")
        seen.add(index)

        status = row.get("status")
        if "similarity_score" not in row:
            raise ValueError("missing_repetition_similarity_score")
        score = row["similarity_score"]
        if status == "comparable" and valid_score(score):
            scores.append(score)
        elif status != "not_comparable" or score is not None:
            raise ValueError("invalid_repetition_similarity_score_or_status")
    return scores


def _combine_legacy(basic, expert, *, input_errors=()):
    """Combine results supplied by one run. Score JSON alone cannot identify the source video."""
    reasons = list(input_errors)
    if not isinstance(basic, dict) or not isinstance(expert, dict):
        reasons.append("invalid_result_object")
    basic = basic if isinstance(basic, dict) else {}
    expert = expert if isinstance(expert, dict) else {}
    if basic.get("exercise") != "squat" or expert.get("exercise") != "squat":
        reasons.append("invalid_or_missing_exercise")

    basic_score = basic.get("average_score")
    expert_score = expert.get("average_similarity_score")
    if not valid_score(basic_score):
        reasons.append("invalid_or_missing_basic_score")
        basic_score = None
    if not valid_score(expert_score):
        reasons.append("invalid_or_missing_expert_score")
        expert_score = None
    if basic.get("unavailable_reason") is not None:
        reasons.append("basic_score_unavailable")

    total = expert.get("user_completed_repetitions")
    basic_total = basic.get("completed_repetitions")
    graded = basic.get("graded_repetitions")
    declared_success = expert.get("comparable_user_repetitions")
    verified_success = None
    minimum_success = None
    success_ratio = None
    if not valid_count(total) or not valid_count(basic_total):
        reasons.append("invalid_or_missing_completed_repetition_count")
    elif basic_total != total:
        reasons.append("completed_repetition_count_mismatch")
    if not valid_count(graded) or not valid_count(basic_total) or not 0 < graded <= basic_total:
        reasons.append("invalid_or_missing_basic_graded_repetition_count")

    if valid_count(total):
        minimum_success = (
            MIN_SUCCESS_NUMERATOR * total + MIN_SUCCESS_DENOMINATOR - 1
        ) // MIN_SUCCESS_DENOMINATOR
        if total == 0:
            reasons.append("no_completed_user_repetitions")
    if not valid_count(declared_success):
        reasons.append("invalid_or_missing_expert_success_count")
    elif valid_count(total) and declared_success > total:
        reasons.append("expert_success_count_exceeds_completed_repetitions")

    status = expert.get("status")
    if status not in ("comparable", "not_comparable"):
        reasons.append("invalid_or_missing_expert_comparison_status")
    elif status == "not_comparable":
        reasons.append("expert_comparison_not_comparable")

    # A not-comparable result may omit all rows when it fails before pairing.
    rows = expert.get("repetitions")
    if valid_count(total) and (status == "comparable" or rows or total == 0):
        try:
            scores = expert_rep_scores(rows, total)
        except ValueError as error:
            reasons.append(str(error))
        else:
            if len(scores) != declared_success or not valid_count(declared_success):
                reasons.append("expert_success_count_does_not_match_scored_repetitions")
            else:
                verified_success = len(scores)
                if total:
                    success_ratio = verified_success / total
                    if MIN_SUCCESS_DENOMINATOR * verified_success < MIN_SUCCESS_NUMERATOR * total:
                        reasons.append("expert_success_ratio_below_minimum")
            # Match compare_expert.py's average precision without recalculating similarity.
            if status == "comparable" and (
                not scores or expert_score != round(fmean(scores), 6)
            ):
                reasons.append("expert_average_does_not_match_scored_repetitions")

    return {
        "status": "withheld" if reasons else "calculated",
        "final_score": None if reasons else basic_score * BASIC_WEIGHT + expert_score * EXPERT_WEIGHT,
        "basic_score": basic_score,
        "expert_score": expert_score,
        "basic_weight": BASIC_WEIGHT,
        "expert_weight": EXPERT_WEIGHT,
        "user_completed_repetitions": total if valid_count(total) else None,
        "expert_comparable_user_repetitions": verified_success,
        "expert_comparison_success_ratio": success_ratio,
        "minimum_expert_success_ratio": MIN_SUCCESS_RATIO,
        "minimum_expert_success_repetitions": minimum_success,
        "reasons": reasons,
    }


def indexed_attempts(manifest, score_key):
    indexed = {}
    for row in manifest["attempts"]:
        identity, kind, score = row["id"], row["kind"], row[score_key]
        if not isinstance(identity, str) or identity in indexed:
            raise ValueError("invalid_or_duplicate_attempt_id")
        parts = identity.split(":")
        if len(parts) != 3 or any(not part.isdecimal() for part in parts):
            raise ValueError("invalid_attempt_frame_id")
        start, bottom, end = map(int, parts)
        if not start <= bottom <= end or start == end:
            raise ValueError("invalid_attempt_frame_order")
        if kind not in ("completed", "shallow") or (score is not None and not valid_score(score)):
            raise ValueError("invalid_attempt_kind_or_score")
        if score_key == "similarity_score" and row["status"] != (
            "comparable" if score is not None else "not_comparable"
        ):
            raise ValueError("invalid_attempt_comparison_status")
        indexed[identity] = (kind, score)
    windows = sorted(tuple(map(int, identity.split(":"))) for identity in indexed)
    if any(current[0] < previous[2] for previous, current in zip(windows, windows[1:])):
        raise ValueError("overlapping_attempt_windows")
    return indexed


def combine_scores(basic, expert, *, input_errors=(), require_alignment=False):
    legacy = _combine_legacy(basic, expert, input_errors=input_errors)
    basic_manifest = basic.get("attempt_alignment") if isinstance(basic, dict) else None
    expert_manifest = expert.get("attempt_alignment") if isinstance(expert, dict) else None
    if basic_manifest is None and expert_manifest is None and not require_alignment:
        return legacy

    # The legacy comparison summary describes completed repetitions only.
    replaced_checks = {
        "invalid_or_missing_expert_score", "expert_comparison_not_comparable",
        "expert_success_ratio_below_minimum", "no_completed_user_repetitions",
        "invalid_or_missing_basic_graded_repetition_count",
    }
    reasons = [reason for reason in legacy["reasons"] if reason not in replaced_checks]
    result = {
        **legacy, "score_basis": "common_attempts",
        "comparison_candidate_count": None, "basic_scored_attempt_count": None,
        "expert_comparable_attempt_count": None, "expert_failed_attempt_count": None,
        "common_scored_attempt_count": None, "attempt_comparison_success_ratio": None,
        "common_evaluation_ratio": None, "common_basic_score": None, "common_expert_score": None,
        "incomplete_attempt_count": None, "unassessable_attempt_count": None,
        "minimum_expert_success_attempts": None, "common_attempt_ids": [],
    }
    try:
        if not isinstance(basic_manifest, dict) or not isinstance(expert_manifest, dict):
            raise ValueError("missing_attempt_alignment")
        source = basic_manifest.get("source")
        if not isinstance(source, str) or not source or source != expert_manifest.get("source"):
            raise ValueError("attempt_source_mismatch")
        basics = indexed_attempts(basic_manifest, "score")
        experts = indexed_attempts(expert_manifest, "similarity_score")
        if {key: kind for key, (kind, _) in basics.items()} != {
            key: kind for key, (kind, _) in experts.items()
        }:
            raise ValueError("attempt_candidate_mismatch")
        for key in ("incomplete_attempt_count", "unassessable_attempt_count"):
            if not valid_count(basic_manifest.get(key)):
                raise ValueError("invalid_excluded_attempt_count")
            result[key] = basic_manifest[key]

        completed_rows = [row for row in basic_manifest["attempts"] if row["kind"] == "completed"]
        completed_comparisons = [row for row in expert_manifest["attempts"] if row["kind"] == "completed"]
        legacy_by_index = {row["user_repetition"]: row for row in expert["repetitions"]}
        for index, row in enumerate(completed_comparisons, 1):
            original = legacy_by_index.get(index)
            if (row["id"] != completed_rows[index - 1]["id"] or
                row.get("user_repetition") != index or
                (original is not None and (
                    row["similarity_score"] != original["similarity_score"] or
                    row["status"] != original["status"]
                ))):
                raise ValueError("completed_attempt_identity_or_score_mismatch")
        basic_values = [score for _, score in basics.values() if score is not None]
        completed_basic = [score for kind, score in basics.values()
                           if kind == "completed" and score is not None]
        completed_expert = [score for kind, score in experts.values()
                            if kind == "completed" and score is not None]
        if sum(kind == "completed" for kind, _ in basics.values()) != basic.get("completed_repetitions"):
            raise ValueError("attempt_completed_count_mismatch")
        if (not valid_count(basic.get("graded_repetitions")) or
            len(completed_basic) != basic["graded_repetitions"] or
            not valid_count(basic.get("graded_attempts")) or
            len(basic_values) != basic["graded_attempts"] or
            (basic_values and round(fmean(basic_values), 3) != legacy["basic_score"])):
            raise ValueError("basic_attempt_scores_inconsistent")
        if (len(completed_expert) != expert.get("comparable_user_repetitions") or
            sorted(completed_expert) != sorted(
                row["similarity_score"] for row in expert["repetitions"] if row["status"] == "comparable"
            )):
            raise ValueError("expert_completed_attempt_scores_inconsistent")

        common = [key for key, (_, score) in basics.items()
                  if score is not None and experts[key][1] is not None]
        total = len(basics)
        success = sum(score is not None for _, score in experts.values())
        result.update(
            comparison_candidate_count=total, basic_scored_attempt_count=len(basic_values),
            expert_comparable_attempt_count=success, expert_failed_attempt_count=total - success,
            common_scored_attempt_count=len(common), common_attempt_ids=common,
            minimum_expert_success_attempts=(
                MIN_SUCCESS_NUMERATOR * total + MIN_SUCCESS_DENOMINATOR - 1
            ) // MIN_SUCCESS_DENOMINATOR,
            attempt_comparison_success_ratio=success / total if total else None,
            common_evaluation_ratio=len(common) / total if total else None,
        )
        if not total:
            reasons.append("no_comparison_candidates")
        elif MIN_SUCCESS_DENOMINATOR * success < MIN_SUCCESS_NUMERATOR * total:
            reasons.append("expert_attempt_success_ratio_below_minimum")
        if not common:
            reasons.append("no_common_scored_attempts")
        else:
            result["common_basic_score"] = fmean(basics[key][1] for key in common)
            result["common_expert_score"] = fmean(experts[key][1] for key in common)
    except (KeyError, TypeError) as error:
        reasons.append(f"invalid_attempt_alignment: {error}")
    except ValueError as error:
        reasons.append(str(error))

    result.update(
        status="withheld" if reasons else "calculated", reasons=reasons,
        final_score=None if reasons else (
            result["common_basic_score"] * BASIC_WEIGHT + result["common_expert_score"] * EXPERT_WEIGHT
        ),
    )
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("basic_json", type=Path)
    parser.add_argument("expert_json", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--require-alignment", action="store_true")
    args = parser.parse_args()

    inputs, errors = {}, []
    for role, path in (("basic", args.basic_json), ("expert", args.expert_json)):
        try:
            inputs[role] = json.loads(path.read_bytes())
        except (OSError, ValueError):
            errors.append(f"invalid_{role}_input_file")

    result = combine_scores(inputs.get("basic", {}), inputs.get("expert", {}),
                            input_errors=errors, require_alignment=args.require_alignment)
    try:
        if args.output.suffix.lower() != ".json":
            raise ValueError("Output must end in .json.")
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("x", encoding="utf-8") as output:
            json.dump(result, output, indent=2, allow_nan=False)
            output.write("\n")
    except (OSError, ValueError) as error:
        parser.exit(1, f"Error: {error}\n")
    print(f"{result['status']} | Final score: {result['final_score']}")


if __name__ == "__main__":
    main()
