"""Regression tests for the independent squat repetition counter."""

import unittest

from count_reps import AttemptSettings, Settings, aligned_samples, count_reps, matches_observation_time, select_side


STAND = [170] * 3
DOWN = [135] * 3 + [90] * 3
UP = [130] * 3 + STAND


def samples(angles):
    return [
        (
            index / 10,
            "multiple_people" if angle == "multiple_people" else "complete",
            {
                "right": (angle, 0.9) if isinstance(angle, int) else None,
                "left": (170, 0.8),
            },
        )
        for index, angle in enumerate(angles)
    ]


class RepetitionTests(unittest.TestCase):
    def count(self, angles):
        return count_reps(samples(angles), "right", Settings())

    def test_two_complete_repetitions(self):
        result = self.count(STAND + DOWN + UP + DOWN + UP)
        self.assertEqual(result["total_repetitions"], 2)
        self.assertFalse(result["has_incomplete_motion"])
        self.assertEqual(result["repetitions"][0], {
            "start_seconds": 0.3,
            "deepest_seconds": 0.6,
            "min_knee_angle_deg": 90,
            "completed_seconds": 1.4,
        })

    def test_threshold_jitter(self):
        result = self.count(
            STAND + [144, 146] * 4 + [135] * 3 + [99, 101] * 4 + [90] * 3
            + [159, 161] * 4 + STAND + [159, 161] * 4
        )
        self.assertEqual(result["total_repetitions"], 1)
        self.assertFalse(result["has_incomplete_motion"])

    def test_shallow_squat(self):
        result = self.count(STAND + [135] * 3 + [112] * 3 + UP)
        self.assertEqual(result["total_repetitions"], 0)
        self.assertEqual(result["incomplete_motions"][0]["reason"], "bottom_not_confirmed")

    def test_never_stands_again(self):
        result = self.count(STAND + DOWN + [150] * 3)
        self.assertEqual(result["total_repetitions"], 0)
        self.assertEqual(result["incomplete_motions"][0]["reason"], "video_ended_before_completion")

    def test_short_gap_does_not_switch_side_or_confirm_standing(self):
        result = self.count(STAND + DOWN + [170, None, 170, 170])
        self.assertEqual(result["total_repetitions"], 0)
        result = self.count(STAND + DOWN + [170, None, 170, 170, 170])
        self.assertEqual(result["total_repetitions"], 1)

    def test_long_gap_requires_new_standing_baseline(self):
        result = self.count(STAND + DOWN + [None] * 3 + UP)
        self.assertEqual(result["total_repetitions"], 0)
        self.assertEqual(result["incomplete_motions"][0]["reason"], "tracking_gap")

    def test_multiple_people_interrupts_active_motion(self):
        result = self.count(STAND + DOWN + ["multiple_people"] + UP + DOWN + UP)
        self.assertEqual(result["total_repetitions"], 1)
        self.assertEqual(result["incomplete_motions"][0]["reason"], "multiple_people")

    def test_initial_bent_motion_is_excluded(self):
        result = self.count(DOWN + UP + DOWN + UP)
        self.assertEqual(result["total_repetitions"], 1)
        self.assertTrue(result["initial_bent_motion_excluded"])
        self.assertTrue(result["has_incomplete_motion"])

    def test_shallow_and_completed_attempts_are_each_recorded_once(self):
        result = self.count(STAND + [135] * 3 + [112] * 3 + UP + DOWN + UP)
        detection = result["attempt_detection"]
        self.assertEqual(result["total_repetitions"], 1)
        self.assertEqual(detection["attempt_count"], 2)
        self.assertEqual(detection["shallow_attempt_count"], 1)
        self.assertEqual(detection["completed_rep_count"], 1)
        shallow, completed = detection["attempts"]
        self.assertEqual(shallow["status"], "shallow")
        self.assertEqual(shallow["start_seconds"], 0.3)
        self.assertEqual(shallow["deepest_seconds"], 0.6)
        self.assertEqual(shallow["end_seconds"], 1.4)
        self.assertEqual(shallow["max_knee_drop_deg"], 58)
        self.assertEqual(completed["end_seconds"], result["repetitions"][0]["completed_seconds"])

    def test_small_flexion_and_short_motion_do_not_count_as_attempts(self):
        small = self.count(STAND + [144] * 4 + STAND)
        self.assertEqual(small["attempt_detection"]["attempt_count"], 0)
        fast_samples = [
            (time / 2, status, knees)
            for time, status, knees in samples(STAND + [130, 130] + STAND)
        ]
        short = count_reps(fast_samples, "right", Settings(hold_seconds=0.04))
        self.assertEqual(len(short["incomplete_motions"]), 1)
        self.assertEqual(short["attempt_detection"]["attempt_count"], 0)

    def test_brief_depth_threshold_crossing_is_not_shallow_or_completed(self):
        result = self.count(STAND + [135] * 3 + [95] + UP)
        attempt, = result["attempt_detection"]["attempts"]
        self.assertEqual(attempt["status"], "incomplete")
        self.assertEqual(attempt["reason"], "bottom_not_held")
        self.assertEqual(result["total_repetitions"], 0)

    def test_ending_before_confirmed_standing_is_incomplete(self):
        result = self.count(STAND + DOWN + [170, 170])
        attempt, = result["attempt_detection"]["attempts"]
        self.assertEqual(attempt["status"], "incomplete")
        self.assertEqual(attempt["reason"], "video_ended_before_completion")
        self.assertIsNone(attempt["end_seconds"])
        self.assertEqual(attempt["last_observed_seconds"], 1.0)

    def test_overlap_or_long_missing_coordinates_make_attempt_unassessable(self):
        for interruption, reason in (
            (["multiple_people"], "multiple_people"),
            ([None] * 3, "tracking_gap"),
        ):
            with self.subTest(reason=reason):
                result = self.count(STAND + DOWN + interruption + UP)
                attempt, = result["attempt_detection"]["attempts"]
                self.assertEqual(attempt["status"], "unassessable")
                self.assertEqual(attempt["reason"], reason)
                self.assertIsNone(attempt["end_seconds"])
                self.assertEqual(attempt["last_observed_seconds"], 0.8)
                self.assertEqual(result["total_repetitions"], 0)

    def test_attempt_settings_cannot_remove_a_completed_rep(self):
        result = count_reps(
            samples(STAND + DOWN + UP), "right", Settings(),
            AttemptSettings(min_knee_drop_deg=180, min_observed_seconds=100),
        )
        self.assertEqual(result["total_repetitions"], 1)
        self.assertEqual(result["attempt_detection"]["attempt_count"], 1)

    def test_side_selection_prefers_coverage_then_confidence(self):
        self.assertEqual(select_side(samples([170, 170]))[0], "right")
        self.assertEqual(select_side(samples([170, None]))[0], "left")
        self.assertIsNone(select_side([(0, "no_person", {"left": None, "right": None})])[0])

    def test_joint_confidence_checked_and_misaligned_files_rejected(self):
        angle = {
            "frame": 0, "time_seconds": 0, "pose_status": "partial",
            "left_knee_angle_deg": 90, "right_knee_angle_deg": 90,
        }
        joint = {"x": 5, "y": 10, "visible": True, "confidence": 0.5}
        pose = {
            "frame": 0, "time_seconds": 0, "status": "partial",
            "joints": {
                f"right_{name}": joint for name in ("hip", "knee", "ankle")
            },
        }
        pose["joints"]["left_knee"] = {**joint, "confidence": 0.49}
        self.assertEqual(
            aligned_samples([angle], [pose])[0][2],
            {"left": None, "right": (90, 0.5)},
        )
        with self.assertRaises(ValueError):
            aligned_samples([angle], [{**pose, "frame": 1}])



class OverlapRecoveryTests(unittest.TestCase):
    def run_sequence(self, angles, *, bad_return=None, metadata=True, times=None, raw_anchor=False):
        sequence = samples(angles)
        if times is not None:
            sequence = [(round(time, 6), status, knees)
                        for time, (_, status, knees) in zip(times, sequence, strict=True)]
        poses = []
        last_time = None
        returning = False
        for index, (time, status, knees) in enumerate(sequence):
            overlap = status == "multiple_people"
            tracking = "overlap" if overlap else "tracked"
            evidence = {"version": 1, "matched": True, "anchor_time": last_time}
            if returning and not overlap and bad_return:
                tracking = bad_return
                evidence = None
            poses.append({"time_seconds": time, "tracking_status": tracking,
                          "tracking_continuity": evidence})
            returning = overlap
            if not overlap and knees["right"] is not None:
                last_time = times[index] if raw_anchor else time
        return count_reps(sequence, "right", Settings(),
                          pose_rows=poses if metadata else None)

    def test_actual_fractional_timestamp_recovers(self):
        angles = STAND + DOWN + ["multiple_people"] + UP + STAND
        # The last observed timestamp before overlap is exactly the reported case.
        times = [12 + index / 15 for index in range(len(angles))]
        self.assertEqual(times[8], 12.533333333333333)
        result = self.run_sequence(angles, times=times, raw_anchor=True)
        self.assertEqual(result["total_repetitions"], 1)
        self.assertEqual(result["attempt_detection"]["attempt_count"], 1)

    def test_timestamp_normalization_and_adjacent_frames(self):
        self.assertTrue(matches_observation_time(12.533333333333333, 12.533333))
        self.assertTrue(matches_observation_time(28.733333333333334, 28.733333))
        self.assertFalse(matches_observation_time(12.533333333333333, 12.6))
        self.assertFalse(matches_observation_time(12.533333333333333, 12.533334))
        for value in (None, True, "12.533333", float("nan"), float("inf")):
            self.assertFalse(matches_observation_time(value, 12.533333))

    def test_exact_gap_boundary_is_inclusive(self):
        angles = STAND + DOWN + ["multiple_people"] + UP
        for gap, expected in ((0.25, 1), (0.250001, 0)):
            times = [index / 10 for index in range(len(angles))]
            times[9] = 0.9
            for index in range(10, len(times)):
                times[index] = 0.8 + gap + (index - 10) / 10
            result = self.run_sequence(angles, times=times, raw_anchor=True)
            self.assertEqual(result["total_repetitions"], expected)

    def test_short_overlap_recovers_once(self):
        result = self.run_sequence(STAND + DOWN + ["multiple_people"] + UP + STAND)
        self.assertEqual(result["total_repetitions"], 1)
        self.assertEqual(result["attempt_detection"]["attempt_count"], 1)

    def test_repeated_overlap_does_not_extend_deadline(self):
        result = self.run_sequence(STAND + DOWN + ["multiple_people"] * 2 + UP)
        self.assertEqual(result["total_repetitions"], 0)
        self.assertEqual(result["attempt_detection"]["unassessable_attempt_count"], 1)

    def test_return_without_anchor_is_rejected(self):
        sequence = samples(STAND + DOWN + ["multiple_people"] + UP)
        rows = [{"time_seconds": time, "tracking_status": "tracked"}
                for time, _, _ in sequence]
        self.assertEqual(count_reps(sequence, "right", Settings(), pose_rows=rows)
                         ["total_repetitions"], 0)

    def test_long_overlap_is_unassessable_once(self):
        result = self.run_sequence(STAND + DOWN + ["multiple_people"] * 5 + UP)
        self.assertEqual(result["total_repetitions"], 0)
        self.assertEqual(result["attempt_detection"]["unassessable_attempt_count"], 1)

    def test_replacement_does_not_recover(self):
        result = self.run_sequence(STAND + DOWN + ["multiple_people"] + UP,
                                   bad_return="selected")
        self.assertEqual(result["total_repetitions"], 0)

    def test_ambiguous_return_does_not_recover(self):
        for status in ("ambiguous_match", "target_lost"):
            result = self.run_sequence(STAND + DOWN + ["multiple_people"] + UP,
                                       bad_return=status)
            self.assertEqual(result["total_repetitions"], 0)

    def test_multiple_short_overlaps_do_not_duplicate(self):
        result = self.run_sequence(STAND + DOWN + ["multiple_people", 130,
                                   "multiple_people", 130] + STAND)
        self.assertEqual(result["total_repetitions"], 1)

    def test_overlap_breaks_bottom_hold(self):
        result = self.run_sequence(STAND + [135] * 3
                                   + [90, "multiple_people", 90, 130] + UP)
        self.assertEqual(result["total_repetitions"], 0)

    def test_overlap_breaks_standing_hold(self):
        result = self.run_sequence(STAND + DOWN
                                   + [170, "multiple_people", 170, 170])
        self.assertEqual(result["total_repetitions"], 0)

    def test_end_during_overlap_is_unassessable(self):
        result = self.run_sequence(STAND + DOWN + ["multiple_people"])
        self.assertEqual(result["attempt_detection"]["unassessable_attempt_count"], 1)
        self.assertEqual(result["total_repetitions"], 0)

    def test_legacy_cache_stays_conservative(self):
        result = self.run_sequence(STAND + DOWN + ["multiple_people"] + UP,
                                   metadata=False)
        self.assertEqual(result["total_repetitions"], 0)

    def test_no_overlap_is_identical(self):
        angles = STAND + DOWN + UP + DOWN + UP
        self.assertEqual(self.run_sequence(angles),
                         count_reps(samples(angles), "right", Settings()))


if __name__ == "__main__":
    unittest.main()
