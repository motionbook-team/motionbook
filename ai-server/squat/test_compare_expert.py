"""Tests for experimental expert-to-user squat comparison."""

import copy
import unittest

from compare_expert import PHASES, PHASE_STEPS, compare_profiles


def profile(*, knee=90, torso=30, depth=0.1, descent=1, ascent=1):
    samples = [
        {"phase_fraction": index / PHASE_STEPS, "knee_angle_deg": knee, "torso_tilt_deg": torso}
        for index in range(PHASE_STEPS + 1)
    ]
    rep = {
        "start_seconds": 0,
        "deepest_seconds": 1,
        "completed_seconds": 2,
        "descent_seconds": descent,
        "ascent_to_confirmed_stand_seconds": ascent,
        "coverage": {"knee_angle_ratio": 1, "torso_tilt_ratio": 1},
        "frame_samples": [
            {"time_seconds": index / 10, "knee_angle_deg": knee, "torso_tilt_deg": torso}
            for index in range(21)
        ],
        "bottom_measurements": {"hip_above_knee_in_thigh_lengths": depth},
        "normalized_phases": {phase: {"samples": copy.deepcopy(samples)} for phase in PHASES},
    }
    return {
        "exercise": "squat",
        "selected_side": "right",
        "completed_repetitions": 1,
        "repetitions": [rep],
        "measurement_definitions": {
            "coordinate_system": "image_pixels_x_right_y_down",
            "normalization_steps_per_phase": PHASE_STEPS,
        },
    }


def compare(expert, user, expert_facing="right", user_facing="right"):
    return compare_profiles(expert, user, expert_facing, user_facing)


class ComparisonTests(unittest.TestCase):
    def test_identical_profiles(self):
        result = compare(profile(), profile())
        self.assertEqual(result["status"], "comparable")
        self.assertEqual(result["average_similarity_score"], 100)

    def test_each_difference_reduces_its_own_score(self):
        for metric, changed in (
            ("knee_angle", profile(knee=115)),
            ("torso_tilt", profile(torso=50)),
            ("depth", profile(depth=-0.1)),
            ("timing", profile(descent=2, ascent=1.5)),
        ):
            with self.subTest(metric=metric):
                rep = compare(profile(), changed)["repetitions"][0]
                self.assertLess(rep["items"][metric]["score"], 100)
                self.assertTrue(all(item["score"] == 100 for key, item in rep["items"].items()
                                    if key != metric))
                self.assertLess(rep["similarity_score"], 100)

    def test_depth_error_is_symmetric(self):
        deeper = compare(profile(depth=0), profile(depth=-0.2))
        shallower = compare(profile(depth=0), profile(depth=0.2))
        self.assertEqual(deeper["average_similarity_score"], shallower["average_similarity_score"])

    def test_direction_must_be_confirmed(self):
        result = compare(profile(), profile(), user_facing=None)
        self.assertEqual(result["reason"], "facing_direction_unconfirmed")
        self.assertIsNone(result["average_similarity_score"])

    def test_confirmed_mirror_is_corrected(self):
        result = compare(profile(), profile(torso=-30), user_facing="left")
        self.assertEqual(result["orientation"]["user_torso_sign_multiplier"], -1)
        self.assertEqual(result["average_similarity_score"], 100)
        uncorrected = compare(profile(), profile(torso=-30))
        self.assertEqual(uncorrected["repetitions"][0]["items"]["torso_tilt"]["score"], 0)

    def test_paired_coverage_checked_per_phase(self):
        expert, user = profile(), profile()
        for instance, start in ((expert, 0), (user, 4)):
            points = instance["repetitions"][0]["normalized_phases"]["descent"]["samples"]
            for point in points[start:start + 4]:
                point["knee_angle_deg"] = None
        result = compare(expert, user)
        self.assertEqual(result["status"], "not_comparable")
        item = result["repetitions"][0]["pairs"][0]["items"]["knee_angle"]
        self.assertEqual(item["reason"], "insufficient_paired_phase_coverage")
        self.assertEqual(item["phases"]["descent"]["paired_samples"], 13)
        self.assertIsNone(result["average_similarity_score"])

    def test_sparse_original_data_is_not_rescued_by_interpolation(self):
        user = profile()
        user["repetitions"][0]["frame_samples"] = user["repetitions"][0]["frame_samples"][::10]
        result = compare(profile(), user)
        self.assertEqual(result["status"], "not_comparable")
        self.assertIn("insufficient_original_samples",
                      result["repetitions"][0]["pairs"][0]["items"]["torso_tilt"]["reason"])

    def test_uses_all_eligible_expert_repetitions(self):
        expert = profile()
        expert["completed_repetitions"] = 2
        expert["repetitions"].append(profile(knee=135)["repetitions"][0])
        result = compare(expert, profile())
        rep = result["repetitions"][0]
        self.assertEqual(len(rep["pairs"]), 2)
        self.assertEqual(rep["items"]["knee_angle"]["score"], 50)
        self.assertEqual(rep["similarity_score"], 82.5)

    def test_no_video_score_when_most_user_repetitions_are_unusable(self):
        user = profile()
        user["completed_repetitions"] = 2
        invalid = profile()["repetitions"][0]
        invalid["coverage"]["torso_tilt_ratio"] = 0.2
        user["repetitions"].append(invalid)
        result = compare(profile(), user)
        self.assertEqual(result["comparable_user_repetitions"], 1)
        self.assertIsNone(result["average_similarity_score"])

    def test_too_many_expert_exclusions_are_not_comparable(self):
        expert = profile()
        expert["completed_repetitions"] = 2
        expert["repetitions"].append({})
        result = compare(expert, profile())
        self.assertEqual(result["reason"], "insufficient_eligible_expert_repetitions")
        self.assertIsNone(result["average_similarity_score"])

    def test_missing_fields_and_zero_repetitions(self):
        self.assertEqual(compare({}, profile())["reason"], "invalid_expert_profile")
        user = profile()
        del user["repetitions"][0]["bottom_measurements"]
        result = compare(profile(), user)
        self.assertEqual(result["repetitions"][0]["pairs"][0]["items"]["depth"]["reason"],
                         "missing_field: bottom_measurements")
        empty = {**profile(), "completed_repetitions": 0, "repetitions": [], "selected_side": None}
        self.assertEqual(compare(empty, profile())["reason"], "no_completed_expert_repetitions")
        self.assertEqual(compare(profile(), empty)["reason"], "no_completed_user_repetitions")


if __name__ == "__main__":
    unittest.main()
