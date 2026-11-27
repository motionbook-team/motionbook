"""Regression tests for cautious side-camera elbow projection diagnostics."""
import json
import unittest
from pathlib import Path

from server.research_side_elbow_projection import side_elbow_projection_evidence
from server.research_elbow_flare import elbow_flare_evidence

from server.research_test_data import RESEARCH_POSE_DIR, requires_research_data

ROOT = RESEARCH_POSE_DIR

def pose(folder, number, view):
    path = ROOT / folder / f"subject_{number}_push_up_{folder}_{view}.mp4.json"
    return json.loads(path.read_text(encoding="utf-8"))

class SideProjectionTests(unittest.TestCase):
    @requires_research_data
    def test_side_view_returns_metrics_but_no_invented_flare_label(self):
        data = pose("bad", "011", "side")
        self.assertEqual(elbow_flare_evidence(data)["assessmentStatus"], "UNASSESSABLE")
        result = side_elbow_projection_evidence(data)
        self.assertEqual(result["status"], "MEASURED_NOT_VALIDATED")
        self.assertGreaterEqual(result["bentFrames"], 15)
        self.assertIsNotNone(result["medianTransverseProjection"])
        self.assertIsNone(result["elbowFlareSuspected"])
        self.assertFalse(result["verifiedAccuracy"])

    def test_missing_keypoints_stay_unassessable(self):
        result = side_elbow_projection_evidence({
            "aspectRatio": 1.7778,
            "samples": [{"time":i*.1,"keypoints":None} for i in range(30)]
        })
        self.assertEqual(result["status"], "INSUFFICIENT_BENT_ARM_FRAMES")
        self.assertEqual(result["bentFrames"], 0)
        self.assertIsNone(result["elbowFlareSuspected"])

    @requires_research_data
    def test_good_side_not_mislabeled(self):
        result = side_elbow_projection_evidence(pose("good","011","side"))
        self.assertIsNone(result["elbowFlareSuspected"])
        self.assertFalse(result["verifiedAccuracy"])

if __name__ == "__main__":
    unittest.main()
