"""Exercise the squat scorer with controlled pose and angle inputs."""

import copy
import unittest

from score_squat import ScoringSettings, depth_score, score_video


def test_inputs(hip_height_difference=0, irregular_torso=False):
    angles, poses = [], []
    for index in range(21):
        time = round(index / 10, 1)
        knee = 80 + abs(index - 10) * 9
        torso = (0, 0, 70, 70)[index % 4] if irregular_torso else 25 - abs(index - 10) * 2
        joints = {
            f"{side}_{name}": {"x": x, "y": y, "confidence": 0.9, "visible": True}
            for side in ("left", "right")
            for name, x, y in (
                ("hip", 10, 50),
                ("knee", 110, 50 + hip_height_difference),
                ("ankle", 110, 150),
                ("shoulder", 12, 10),
            )
        }
        angles.append({
            "frame": index, "time_seconds": time, "pose_status": "complete",
            "right_knee_angle_deg": knee, "right_torso_tilt_deg": torso,
            "left_knee_angle_deg": knee, "left_torso_tilt_deg": torso,
        })
        poses.append({"frame": index, "time_seconds": time, "status": "complete", "joints": joints})
    report = {
        "selected_side": "right", "total_repetitions": 1, "initial_bent_motion_excluded": True,
        "repetitions": [{
            "start_seconds": 0, "deepest_seconds": 1,
            "completed_seconds": 2, "min_knee_angle_deg": 80,
        }],
        "incomplete_motions": [{"start_seconds": 2.2, "reason": "video_ended_before_completion"}],
    }
    return angles, poses, report


def with_shallow_attempt(inputs, *, height_difference=65, irregular_torso=False):
    angles, poses, _ = test_inputs(height_difference, irregular_torso)
    for index, (angle, pose) in enumerate(zip(angles, poses, strict=True)):
        knee = 110 + abs(index - 10) * 6
        angle.update(right_knee_angle_deg=knee, left_knee_angle_deg=knee)
        for row in (angle, pose):
            row["frame"] += 21
            row["time_seconds"] = round(row["time_seconds"] + 3, 1)
    inputs[0].extend(angles)
    inputs[1].extend(poses)
    inputs[2]["attempt_detection"] = {"attempts": [{
        "status": "shallow", "reason": "bottom_not_confirmed",
        "start_seconds": 3, "deepest_seconds": 4, "end_seconds": 5,
        "min_knee_angle_deg": 110, "standing_knee_angle_deg": 170,
    }]}
    return inputs


class ScoringTests(unittest.TestCase):
    def score(self, inputs):
        return score_video(*inputs, ScoringSettings())

    def test_parallel_depth_and_no_extra_deep_bonus(self):
        parallel = self.score(test_inputs())
        deeper = self.score(test_inputs(hip_height_difference=-30))
        for result in (parallel, deeper):
            self.assertEqual(result["average_score"], 100)
            self.assertEqual(result["repetitions"][0]["items"]["depth"]["score"], 30)
        self.assertTrue(any("평행 깊이에 도달" in text for text in parallel["feedback"]["good"]))

    def test_shallow_depth_is_penalized_and_distance_is_normalized(self):
        inputs = test_inputs(hip_height_difference=60)
        result = self.score(inputs)
        depth = result["repetitions"][0]["items"]["depth"]
        self.assertGreater(depth["score"], 0)
        self.assertLess(depth["score"], 30)
        self.assertTrue(result["feedback"]["improve"])
        bottom = copy.deepcopy(inputs[1][10])
        for joint in bottom["joints"].values():
            joint["x"] *= 3
            joint["y"] *= 3
        self.assertEqual(depth_score(bottom, "right", 80, ScoringSettings())["score"], depth["score"])

    def test_missing_selected_hip_never_switches_side(self):
        inputs = test_inputs()
        inputs[1][10]["joints"]["right_hip"] = None
        result = self.score(inputs)
        rep = result["repetitions"][0]
        self.assertIsNone(rep["items"]["depth"]["score"])
        self.assertIn("missing_joint", rep["unavailable_items"]["depth"])
        self.assertIsNone(result["average_score"])
        self.assertFalse(any("평행 깊이" in line for line in result["feedback"]["good"]))

    def test_irregular_torso_is_penalized_not_forward_lean(self):
        result = self.score(test_inputs(irregular_torso=True))
        self.assertLess(result["repetitions"][0]["items"]["torso_stability"]["score"], 25)
        steady = test_inputs()
        for row in steady[0]:
            row["right_torso_tilt_deg"] += 40
        self.assertEqual(self.score(steady)["repetitions"][0]["items"]["torso_stability"]["score"], 25)

    def test_clipped_repetition_is_recorded_but_ungraded(self):
        result = self.score(test_inputs())
        self.assertEqual(result["graded_repetitions"], 1)
        self.assertTrue(result["initial_bent_motion_excluded"])
        self.assertEqual(result["incomplete_motions"], [
            {"start_seconds": 2.2, "reason": "video_ended_before_completion"}
        ])

    def test_no_completed_repetitions_has_no_average_or_feedback(self):
        inputs = test_inputs()
        inputs[2].update(total_repetitions=0, repetitions=[], selected_side=None)
        result = self.score(inputs)
        self.assertIsNone(result["average_score"])
        self.assertEqual(result["unavailable_reason"], "no_completed_repetitions")
        self.assertEqual(result["feedback"], {"good": [], "improve": [], "tip": []})

    def test_unavailable_torso_preserves_other_items(self):
        inputs = test_inputs()
        for pose in inputs[1]:
            pose["joints"]["right_shoulder"]["confidence"] = 0.49
        result = self.score(inputs)
        rep = result["repetitions"][0]
        self.assertIsNone(rep["items"]["torso_stability"]["score"])
        self.assertEqual(rep["items"]["depth"]["score"], 30)
        self.assertIsNone(rep["total_score"])
        self.assertIsNone(result["average_score"])
        self.assertFalse(any("상체" in line for lines in result["feedback"].values() for line in lines))

    def test_shallow_attempt_changes_average_without_changing_completed_score(self):
        baseline = self.score(test_inputs())
        result = self.score(with_shallow_attempt(test_inputs()))
        shallow, = result["shallow_attempts"]
        self.assertEqual(result["repetitions"], baseline["repetitions"])
        self.assertEqual(result["completed_repetitions"], 1)
        self.assertEqual(result["graded_repetitions"], 1)
        self.assertEqual(result["graded_shallow_attempts"], 1)
        self.assertEqual(result["graded_attempts"], 2)
        self.assertEqual(shallow["items"]["completion"]["score"], 25)
        self.assertLess(shallow["items"]["depth"]["score"], 30)
        self.assertEqual(result["average_score"], round((100 + shallow["total_score"]) / 2, 3))

    def test_shallow_depth_and_motion_use_measured_values(self):
        inputs = with_shallow_attempt(test_inputs(), height_difference=40)
        deeper, = self.score(inputs)["shallow_attempts"]
        inputs = with_shallow_attempt(test_inputs(), height_difference=75, irregular_torso=True)
        for index, knee in enumerate((170, 160, 150, 140, 152, 130, 145, 122, 135, 116, 110)):
            inputs[0][21 + index]["right_knee_angle_deg"] = knee
        shallow, = self.score(inputs)["shallow_attempts"]
        self.assertLess(shallow["items"]["depth"]["score"], deeper["items"]["depth"]["score"])
        self.assertLess(shallow["items"]["torso_stability"]["score"], 25)
        self.assertLess(shallow["items"]["movement_control"]["score"], 20)

    def test_short_phase_preserves_depth_but_excludes_attempt_from_average(self):
        inputs = with_shallow_attempt(test_inputs())
        inputs[2]["attempt_detection"]["attempts"][0]["start_seconds"] = 3.8
        inputs[1][28]["joints"]["right_shoulder"]["visible"] = False
        result = self.score(inputs)
        shallow, = result["shallow_attempts"]
        self.assertIsNotNone(shallow["items"]["depth"]["score"])
        for name in ("torso_stability", "movement_control"):
            self.assertIsNone(shallow["items"][name]["score"])
            self.assertEqual(shallow["unavailable_items"][name], "insufficient_reliable_phase_samples")
        self.assertIsNone(shallow["total_score"])
        self.assertEqual(result["average_score"], 100)

    def test_missing_ending_knee_has_no_completion_score(self):
        inputs = with_shallow_attempt(test_inputs())
        inputs[1][-1]["joints"]["right_knee"]["confidence"] = 0.49
        shallow, = self.score(inputs)["shallow_attempts"]
        self.assertIsNone(shallow["items"]["completion"]["score"])
        self.assertIsNone(shallow["total_score"])

    def test_excludes_unfinished_unassessable_and_duplicate_attempts(self):
        inputs = with_shallow_attempt(test_inputs())
        attempts = inputs[2]["attempt_detection"]["attempts"]
        attempts.extend([
            {**attempts[0]},
            {"status": "incomplete", "reason": "video_ended_before_completion"},
            {"status": "unassessable", "reason": "tracking_gap"},
            {"status": "completed"},
        ])
        result = self.score(inputs)
        self.assertEqual(result["graded_attempts"], 2)
        self.assertEqual([entry["exclusion_reason"] for entry in result["excluded_attempts"]], [
            "invalid_attempt_data: duplicate_attempt_start",
            "video_ended_before_completion",
            "tracking_gap",
        ])

    def test_short_shallow_descent_recovers_contiguous_motion(self):
        inputs = with_shallow_attempt(test_inputs())
        inputs[2]["attempt_detection"]["attempts"][0]["start_seconds"] = 3.8
        result = self.score(inputs)
        attempt, = result["shallow_attempts"]
        self.assertEqual(attempt["start_seconds"], 3.8)
        self.assertEqual(attempt["scoring_descent_start_seconds"], 3.3)
        self.assertEqual(attempt["recovered_descent_frames"], 5)
        self.assertIsNotNone(attempt["total_score"])
        self.assertEqual(result["repetitions"], self.score(test_inputs())["repetitions"])

    def test_recovery_does_not_cross_previous_attempt_end(self):
        inputs = with_shallow_attempt(test_inputs())
        attempts = inputs[2]["attempt_detection"]["attempts"]
        attempts[0]["start_seconds"] = 3.8
        attempts.insert(0, {
            "status": "unassessable", "reason": "tracking_gap",
            "start_seconds": 3.0, "last_observed_seconds": 3.6,
        })
        attempt, = self.score(inputs)["shallow_attempts"]
        self.assertEqual(attempt["scoring_descent_start_seconds"], 3.7)
        self.assertIsNone(attempt["total_score"])

    def test_recovery_stops_at_missing_frame_or_unreliable_knee(self):
        for cause in ("frame_gap", "missing_knee", "overlap"):
            with self.subTest(cause=cause):
                inputs = with_shallow_attempt(test_inputs())
                inputs[2]["attempt_detection"]["attempts"][0]["start_seconds"] = 3.8
                if cause == "frame_gap":
                    for rows in inputs[:2]:
                        for frame in rows[29:]:
                            frame["frame"] += 1
                elif cause == "missing_knee":
                    inputs[1][28]["joints"]["right_knee"]["visible"] = False
                else:
                    inputs[0][28]["pose_status"] = inputs[1][28]["status"] = "multiple_people"
                attempt, = self.score(inputs)["shallow_attempts"]
                self.assertEqual(attempt["recovered_descent_frames"], 0)
                self.assertIsNone(attempt["total_score"])

    def test_recovery_excludes_flat_ascending_and_small_jitter_frames(self):
        for previous_angle in (122, 118, 122.5):
            with self.subTest(previous_angle=previous_angle):
                inputs = with_shallow_attempt(test_inputs())
                inputs[2]["attempt_detection"]["attempts"][0]["start_seconds"] = 3.8
                inputs[0][28]["right_knee_angle_deg"] = previous_angle
                attempt, = self.score(inputs)["shallow_attempts"]
                self.assertEqual(attempt["recovered_descent_frames"], 0)

if __name__ == "__main__":
    unittest.main()
