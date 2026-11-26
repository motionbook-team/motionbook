"""Regression checks for conservative shallow push-up cue.

The cohort audit is not held-out accuracy: thresholds were explored using
this same dataset; video labels are not repetition ground truth.
"""
import json
import unittest
from copy import deepcopy
from pathlib import Path
from server.research_shallow_depth import shallow_depth_evidence
from server.research_knee_support import knee_support_evidence
from server.research_hip_alignment import hip_alignment_evidence
from server.routers.studio_pushup_engine import load_model, classify

from server.research_test_data import RESEARCH_DATA_ROOT, requires_research_data

ROOT = RESEARCH_DATA_ROOT
POSE = ROOT / "error-label-research-20261120" / "STUDIO_LIVE_TEST_20261123" / "pose-115956.json"


def read(path):
    return json.loads(path.read_text(encoding="utf8"))


@requires_research_data
class DepthTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.target = read(POSE)

    def test_new_user_video_shallow(self):
        x = shallow_depth_evidence(self.target)
        self.assertTrue(x["shallowDepthSuspected"])
        self.assertEqual(x["observedFrames"], 78)
        self.assertGreater(x["elbowP10Degrees"], 140)
        self.assertLess(x["elbowMotionSpreadDegrees"], 30)
        self.assertEqual(x["cycleSignalPerSecond"], 0)
        self.assertEqual(classify(self.target, load_model())["predictedLabel"], "ERROR")
        self.assertFalse(knee_support_evidence(self.target)["suspected"])
        self.assertFalse(hip_alignment_evidence(self.target)["hipLowSuspected"])

    def test_known_partial_motion_signals(self):
        for number in ("016", "024"):
            path = ROOT / "pose-10fps" / "bad" / f"subject_{number}_push_up_bad_side.mp4.json"
            with self.subTest(number=number):
                self.assertTrue(shallow_depth_evidence(read(path))["shallowDepthSuspected"])

    def test_normal_016_not_tagged(self):
        path = ROOT / "pose-10fps" / "good" / "subject_016_push_up_good_side.mp4.json"
        self.assertFalse(shallow_depth_evidence(read(path))["shallowDepthSuspected"])

    def test_cohort_counts_and_no_good_folder_flags(self):
        # This checks for regressions within existing sources, NOT accuracy.
        paths = list((ROOT / "pose-10fps").glob("*/*.json"))
        self.assertEqual(len(paths), 136)
        hits = [(p.parent.name, p.name) for p in paths
                if shallow_depth_evidence(read(p))["shallowDepthSuspected"]]
        self.assertEqual({n for folder, n in hits},
                         {"subject_016_push_up_bad_side.mp4.json",
                          "subject_024_push_up_bad_side.mp4.json"})
        self.assertTrue(all(folder == "bad" for folder, _ in hits))

    def test_missing_confidence_not_flagged(self):
        broken = deepcopy(self.target)
        for row in broken["samples"]:
            for idx in (5, 6, 7, 8, 9, 10):
                row["keypoints"][idx][2] = 0
        self.assertFalse(shallow_depth_evidence(broken)["shallowDepthSuspected"])

    def test_static_plank_not_flagged(self):
        still = deepcopy(self.target)
        first = deepcopy(still["samples"][0]["keypoints"])
        for row in still["samples"]:
            row["keypoints"] = deepcopy(first)
        self.assertFalse(shallow_depth_evidence(still)["shallowDepthSuspected"])


if __name__ == "__main__":
    unittest.main()
