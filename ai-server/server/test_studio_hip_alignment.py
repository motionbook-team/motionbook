"""Conservative coaching-gate regression tests.

These checks are not claims of real-world accuracy.
"""
import json
import unittest
from copy import deepcopy
from pathlib import Path

from server.research_hip_alignment import hip_alignment_evidence
from server.research_knee_support import knee_support_evidence
from server.routers.studio_pushup_engine import load_model, classify

from server.research_test_data import RESEARCH_DATA_ROOT, requires_research_data

ROOT = RESEARCH_DATA_ROOT
TARGET = ROOT / "error-label-research-20261120" / "STUDIO_LIVE_TEST_20261123" / "pose-112004.json"


class HipAlignmentReviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pose = json.loads(TARGET.read_text(encoding="utf8")) if TARGET.exists() else None

    @requires_research_data
    def test_actual_new_user_video_has_sustained_low_hip_signal(self):
        result = hip_alignment_evidence(self.pose)
        self.assertTrue(result["hipLowSuspected"])
        self.assertEqual(result["visibleFrames"], 87)
        self.assertGreater(result["belowLineFrameFraction"], 0.9)
        self.assertFalse(result["isClinicallyValidated"])
        self.assertFalse(knee_support_evidence(self.pose)["suspected"])
        self.assertEqual(classify(self.pose, load_model())["predictedLabel"], "ERROR")

    @requires_research_data
    def test_existing_136_videos_no_unintended_trigger(self):
        paths = list((ROOT / "pose-10fps").glob("*/*.json"))
        self.assertEqual(len(paths), 136)
        triggered = [
            p.name for p in paths
            if hip_alignment_evidence(json.loads(p.read_text(encoding="utf8")))["hipLowSuspected"]
        ]
        self.assertEqual(triggered, [])

    @requires_research_data
    def test_horizontal_direction_independence(self):
        mirrored = deepcopy(self.pose)
        for sample in mirrored["samples"]:
            for point in sample["keypoints"]:
                point[0] = 1 - point[0]
        self.assertTrue(hip_alignment_evidence(mirrored)["hipLowSuspected"])

    @requires_research_data
    def test_no_confidence_means_no_advice(self):
        broken = deepcopy(self.pose)
        for sample in broken["samples"]:
            for joint in (5, 6, 11, 12, 15, 16):
                sample["keypoints"][joint][2] = 0.05
        self.assertFalse(hip_alignment_evidence(broken)["hipLowSuspected"])

    @requires_research_data
    def test_short_or_nearly_vertical_video_not_flagged(self):
        short = deepcopy(self.pose)
        short["samples"] = short["samples"][:8]
        self.assertFalse(hip_alignment_evidence(short)["hipLowSuspected"])
        vertical = deepcopy(self.pose)
        for sample in vertical["samples"]:
            for joint in (15, 16):
                sample["keypoints"][joint][0] = sample["keypoints"][5][0]
        self.assertFalse(hip_alignment_evidence(vertical)["hipLowSuspected"])


if __name__ == "__main__":
    unittest.main()
