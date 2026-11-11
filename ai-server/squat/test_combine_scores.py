"""Tests for squat score eligibility and the fixed weighted total."""

import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from combine_scores import combine_scores


def inputs(basic_score=80, expert_score=90, total=5, success=5):
    basic = {
        "exercise": "squat", "average_score": basic_score,
        "completed_repetitions": total, "graded_repetitions": total,
    }
    expert = {
        "exercise": "squat", "status": "comparable",
        "average_similarity_score": expert_score,
        "user_completed_repetitions": total, "comparable_user_repetitions": success,
        "repetitions": [
            {
                "user_repetition": index,
                "status": "comparable" if index <= success else "not_comparable",
                "similarity_score": expert_score if index <= success else None,
            }
            for index in range(1, total + 1)
        ],
    }
    return basic, expert


class CombineTests(unittest.TestCase):
    def assert_withheld(self, result, reason):
        self.assertEqual(result["status"], "withheld")
        self.assertIsNone(result["final_score"])
        self.assertIn(reason, result["reasons"])

    def test_fixed_score_examples(self):
        for basic, expert, expected in ((80, 90, 85), (100, 0, 50), (0, 100, 50), (95, 95, 95)):
            with self.subTest(basic=basic, expert=expert):
                result = combine_scores(*inputs(basic, expert))
                self.assertEqual(result["status"], "calculated")
                self.assertEqual(result["final_score"], expected)

    def test_success_threshold_examples(self):
        for total, success, expected, minimum in (
            (5, 4, 85, 4), (5, 3, None, 4), (10, 8, 85, 8),
            (10, 7, None, 8), (3, 2, None, 3),
        ):
            with self.subTest(total=total, success=success):
                result = combine_scores(*inputs(total=total, success=success))
                self.assertEqual(result["final_score"], expected)
                self.assertEqual(result["minimum_expert_success_repetitions"], minimum)
                self.assertEqual(result["expert_comparison_success_ratio"], success / total)
                if expected is None:
                    self.assert_withheld(result, "expert_success_ratio_below_minimum")

    def test_zero_completed_repetitions(self):
        self.assert_withheld(combine_scores(*inputs(total=0, success=0)), "no_completed_user_repetitions")

    def test_success_count_exceeds_total(self):
        self.assert_withheld(combine_scores(*inputs(total=3, success=4)),
                             "expert_success_count_exceeds_completed_repetitions")

    def test_not_comparable(self):
        basic, expert = inputs()
        expert["status"] = "not_comparable"
        self.assert_withheld(combine_scores(basic, expert), "expert_comparison_not_comparable")

    def test_null_basic_score_keeps_expert_score(self):
        result = combine_scores(*inputs(basic_score=None))
        self.assert_withheld(result, "invalid_or_missing_basic_score")
        self.assertEqual(result["expert_score"], 90)

    def test_null_expert_score_keeps_basic_score(self):
        result = combine_scores(*inputs(expert_score=None))
        self.assert_withheld(result, "invalid_or_missing_expert_score")
        self.assertEqual(result["basic_score"], 80)

    def test_invalid_scores_are_never_numbers(self):
        for value in ("90", float("nan"), float("inf"), float("-inf"), True, False, 100.01, -1):
            with self.subTest(value=value):
                self.assert_withheld(combine_scores(*inputs(basic_score=value)),
                                     "invalid_or_missing_basic_score")
                self.assert_withheld(combine_scores(*inputs(expert_score=value)),
                                     "invalid_or_missing_expert_score")

    def test_no_video_evidence_is_required_or_claimed(self):
        # Matching counts alone cannot identify whether inputs came from the same video.
        result = combine_scores(*inputs())
        self.assertEqual(result["final_score"], 85)
        self.assertNotIn("video_match_status", result)

    def test_success_count_must_equal_number_of_scored_rows(self):
        basic, expert = inputs(success=4)
        expert["comparable_user_repetitions"] = 5
        result = combine_scores(basic, expert)
        self.assert_withheld(result, "expert_success_count_does_not_match_scored_repetitions")
        self.assertIsNone(result["expert_comparison_success_ratio"])

    def test_expert_mean_excludes_unscored_rows(self):
        basic, expert = inputs(expert_score=75, success=4)
        for row, score in zip(expert["repetitions"], (60, 70, 80, 90)):
            row["similarity_score"] = score
        self.assertEqual(combine_scores(basic, expert)["final_score"], 77.5)
        expert["average_similarity_score"] = 60  # Including the fifth row as zero.
        self.assert_withheld(combine_scores(basic, expert),
                             "expert_average_does_not_match_scored_repetitions")

    def test_duplicate_user_repetition_cannot_inflate_success(self):
        basic, expert = inputs()
        expert["repetitions"][1]["user_repetition"] = 1
        self.assert_withheld(combine_scores(basic, expert), "invalid_or_duplicate_user_repetition")

    def test_missing_counts_and_disagreement(self):
        basic, expert = inputs()
        basic["completed_repetitions"] = 6
        self.assert_withheld(combine_scores(basic, expert), "completed_repetition_count_mismatch")
        del expert["user_completed_repetitions"]
        self.assert_withheld(combine_scores(basic, expert), "invalid_or_missing_completed_repetition_count")
        del expert["comparable_user_repetitions"]
        self.assert_withheld(combine_scores(basic, expert), "invalid_or_missing_expert_success_count")

    def test_cli_without_provenance_and_with_invalid_input(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            basic, expert = inputs()
            files = {role: root / f"{role}.json" for role in ("basic", "expert")}
            for role, payload in (("basic", basic), ("expert", expert)):
                files[role].write_text(json.dumps(payload), encoding="utf-8")
            script = Path(__file__).with_name("combine_scores.py")
            command = [sys.executable, "-B", script, files["basic"], files["expert"], "--output"]
            output = root / "calculated.json"
            subprocess.run([*command, output], check=True, capture_output=True)
            self.assertEqual(json.loads(output.read_text(encoding="utf-8"))["final_score"], 85)
            files["expert"].write_text("{broken JSON", encoding="utf-8")
            output = root / "invalid.json"
            subprocess.run([*command, output], check=True, capture_output=True)
            self.assert_withheld(json.loads(output.read_text(encoding="utf-8")), "invalid_expert_input_file")


if __name__ == "__main__":
    unittest.main()
