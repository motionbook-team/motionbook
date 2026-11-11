"""Regression checks for common-attempt scoring and candidate coverage."""

import unittest

from combine_scores import combine_scores
from attempt_alignment import basic_manifest
from compare_expert import Settings, compare_profiles, compare_with_attempts
from test_compare_expert import profile


def inputs(total=5, successful=4, basic_success=None):
    if basic_success is None:
        basic_success = set(range(total))
    basic_rows = [
        {"id": f"{i * 3}:{i * 3 + 1}:{i * 3 + 2}", "kind": "completed" if i == 0 else "shallow",
         "score": 80 if i in basic_success else None}
        for i in range(total)
    ]
    expert_rows = [
        {"id": row["id"], "kind": row["kind"], "user_repetition": i + 1,
         "status": "comparable" if i < successful else "not_comparable",
         "similarity_score": 90 if i < successful else None}
        for i, row in enumerate(basic_rows)
    ]
    basic = {
        "exercise": "squat", "completed_repetitions": 1,
        "graded_repetitions": int(0 in basic_success), "graded_attempts": len(basic_success),
        "average_score": 80 if basic_success else None,
        "attempt_alignment": {
            "source": "/job/reps.json", "attempts": basic_rows,
            "incomplete_attempt_count": 1, "unassessable_attempt_count": 0,
        },
    }
    completed = [{key: expert_rows[0][key] for key in ("user_repetition", "status", "similarity_score")}]
    expert = {
        "exercise": "squat", "user_completed_repetitions": 1,
        "comparable_user_repetitions": int(successful > 0),
        "status": "comparable" if successful else "not_comparable",
        "average_similarity_score": 90 if successful else None, "repetitions": completed,
        "attempt_alignment": {"source": "/job/reps.json", "attempts": expert_rows},
    }
    return basic, expert


class CommonAttemptTests(unittest.TestCase):
    def test_completed_scores_preserved_and_failed_shallow_remains_candidate(self):
        expert, user = profile(), profile()
        expected = compare_profiles(expert, user, "right", "right", Settings())
        user["attempt_alignment"] = {
            "source": "/run/reps.json",
            "attempts": [
                {"id": "0:10:20", "kind": "completed", "completed_repetition": 1},
                {"id": "30:40:50", "kind": "shallow", "profile": profile(knee=115)["repetitions"][0]},
                {"id": "60:70:80", "kind": "shallow", "profile_error": "insufficient_data"},
            ],
        }
        actual = compare_with_attempts(expert, user, "right", "right", Settings())
        self.assertEqual({key: value for key, value in actual.items() if key != "attempt_alignment"}, expected)
        rows = actual["attempt_alignment"]["attempts"]
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[0]["similarity_score"], 100)
        self.assertLess(rows[1]["similarity_score"], 100)
        self.assertIsNone(rows[2]["similarity_score"])
        self.assertEqual(rows[2]["reasons"], ["insufficient_data"])

    def test_unknown_facing_fails_all_candidates(self):
        expert, user = profile(), profile()
        user["attempt_alignment"] = {
            "source": "/run/reps.json",
            "attempts": [{"id": "0:10:20", "kind": "completed", "completed_repetition": 1}],
        }
        result = compare_with_attempts(expert, user, "right", None, Settings())
        row = result["attempt_alignment"]["attempts"][0]
        self.assertEqual(row["status"], "not_comparable")
        self.assertIsNone(row["similarity_score"])
        self.assertIn("facing_direction_unconfirmed", row["reasons"])

    def test_identity_uses_original_frames_and_excludes_unfinished_attempt(self):
        window = {"start_seconds": 0.1, "deepest_seconds": 0.2, "end_seconds": 0.3,
                  "min_knee_angle_deg": 110, "status": "shallow"}
        report = {
            "repetitions": [],
            "attempt_detection": {"attempts": [window, {"status": "incomplete"}]},
        }
        scored = {"repetitions": [], "shallow_attempts": [
            {**window, "scoring_descent_start_seconds": 0.0, "total_score": 70},
        ]}
        angles = [{"frame": i, "time_seconds": i / 10} for i in range(4)]
        result = basic_manifest(angles, report, scored, "/run/reps.json")
        self.assertEqual(result["attempts"][0]["id"], "1:2:3")
        self.assertEqual(result["attempts"][0]["scoring_descent_start_seconds"], 0.0)
        self.assertEqual(result["incomplete_attempt_count"], 1)
        report["attempt_detection"]["attempts"].append(window)
        with self.assertRaisesRegex(ValueError, "Duplicate attempt"):
            basic_manifest(angles, report, scored, "/run/reps.json")

    def test_exact_coverage_boundaries(self):
        for total, success, allowed in ((5, 4, True), (5, 3, False), (10, 8, True),
                                        (10, 7, False), (3, 2, False)):
            with self.subTest(total=total, success=success):
                result = combine_scores(*inputs(total, success))
                self.assertEqual(result["status"], "calculated" if allowed else "withheld")
                self.assertEqual(result["final_score"], 85 if allowed else None)
                self.assertEqual(result["attempt_comparison_success_ratio"], success / total)

    def test_intersection_uses_only_matching_scores(self):
        basic, expert = inputs(basic_success={0, 4})
        basic["attempt_alignment"]["attempts"][0]["score"] = 60
        basic["average_score"] = 70
        result = combine_scores(basic, expert)
        self.assertEqual(result["common_scored_attempt_count"], 1)
        self.assertEqual(result["common_basic_score"], 60)
        self.assertEqual(result["final_score"], 75)
        self.assertEqual(result["common_evaluation_ratio"], 0.2)
        self.assertEqual(result["attempt_comparison_success_ratio"], 0.8)

    def test_zero_intersection_withholds(self):
        result = combine_scores(*inputs(basic_success={4}))
        self.assertIsNone(result["final_score"])
        self.assertIn("no_common_scored_attempts", result["reasons"])

    def test_no_candidate_withholds(self):
        basic, expert = inputs()
        basic["attempt_alignment"]["attempts"] = []
        expert["attempt_alignment"]["attempts"] = []
        result = combine_scores(basic, expert)
        self.assertIsNone(result["final_score"])

    def test_mismatched_duplicate_or_invalid_identity(self):
        for mode in ("mismatch", "duplicate", "kind", "source", "frame_order", "completed_order", "overlap"):
            basic, expert = inputs()
            rows = expert["attempt_alignment"]["attempts"]
            if mode == "mismatch":
                rows[-1]["id"] = "91:92:93"
            elif mode == "duplicate":
                rows[-1]["id"] = rows[0]["id"]
            elif mode == "kind":
                rows[-1]["kind"] = "completed"
            elif mode == "source":
                expert["attempt_alignment"]["source"] = "/another-job/reps.json"
            elif mode == "frame_order":
                rows[-1]["id"] = "5:4:3"
            elif mode == "overlap":
                rows[-1]["id"] = "0:1:3"
                basic["attempt_alignment"]["attempts"][-1]["id"] = "0:1:3"
            else:
                rows[0]["user_repetition"] = 2
            with self.subTest(mode=mode):
                self.assertIsNone(combine_scores(basic, expert)["final_score"])

    def test_invalid_numeric_scores(self):
        for value in (True, float("nan"), float("inf"), -1, 101, "90"):
            for role in ("basic", "expert"):
                basic, expert = inputs()
                target, key = (basic, "score") if role == "basic" else (expert, "similarity_score")
                target["attempt_alignment"]["attempts"][1][key] = value
                with self.subTest(value=value, role=role):
                    self.assertIsNone(combine_scores(basic, expert)["final_score"])

    def test_zero_is_valid(self):
        basic, expert = inputs(1, 1)
        basic["average_score"] = basic["attempt_alignment"]["attempts"][0]["score"] = 0
        result = combine_scores(basic, expert)
        self.assertEqual(result["final_score"], 45)

    def test_missing_alignment_does_not_fall_back_in_runner(self):
        basic, expert = inputs()
        del basic["attempt_alignment"]
        del expert["attempt_alignment"]
        result = combine_scores(basic, expert, require_alignment=True)
        self.assertIsNone(result["final_score"])
        self.assertIn("missing_attempt_alignment", result["reasons"])

    def test_count_and_average_corruption(self):
        for mode in ("completed_count", "graded", "basic_average", "expert_average", "status", "missing"):
            basic, expert = inputs()
            if mode == "completed_count":
                basic["completed_repetitions"] = 2
            elif mode == "graded":
                basic["graded_attempts"] = 4
            elif mode == "basic_average":
                basic["average_score"] = 70
            elif mode == "expert_average":
                expert["average_similarity_score"] = 70
            elif mode == "status":
                expert["attempt_alignment"]["attempts"][1]["status"] = "not_comparable"
            else:
                del expert["attempt_alignment"]
            with self.subTest(mode=mode):
                self.assertIsNone(combine_scores(basic, expert)["final_score"])

    def test_completed_only_legacy_is_supported(self):
        basic, expert = inputs(1, 1)
        del basic["attempt_alignment"]
        del expert["attempt_alignment"]
        result = combine_scores(basic, expert)
        self.assertEqual(result["final_score"], 85)
        self.assertNotIn("score_basis", result)


if __name__ == "__main__":
    unittest.main()
