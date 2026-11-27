"""Tests for the actual trained 109-video PUSHUP model adapter."""
import json
import math
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from server.routers.studio_pushup_engine import NAMES, POSE_WEIGHTS, classify, load_model, status, process
from server.research_knee_support import knee_support_evidence
from server.research_pushup_features import FEATURE_NAMES, enhanced_features

from server.research_test_data import RESEARCH_DATA_ROOT, requires_research_data

ROOT = RESEARCH_DATA_ROOT


class StudioPushupEngineTests(unittest.TestCase):
    def test_model_is_registered(self):
        self.assertEqual(status()["ready"], POSE_WEIGHTS.is_file())
        self.assertEqual(load_model()["trainingVideos"], 109)
        if not POSE_WEIGHTS.is_file():
            self.assertEqual(status()["error"], "POSE_MODEL_WEIGHTS_MISSING")

    def test_status_reports_missing_pose_weights(self):
        from unittest.mock import patch
        with patch("server.routers.studio_pushup_engine.POSE_WEIGHTS", ROOT / "missing-yolo26n-pose.pt"):
            result = status()
        self.assertFalse(result["ready"])
        self.assertEqual(result["error"], "POSE_MODEL_WEIGHTS_MISSING")

    def test_feature_names_exact(self):
        expected = ["elbow_p10", "arm_below_100_fraction", "body_sag_abs_median",
                    "line_p10", "hip_p10", "elbow_asym_median",
                    "relative_cycle_count", "pose_coverage"]
        self.assertEqual(NAMES, expected)

    @requires_research_data
    def test_original_training_extractor_parity(self):
        import csv
        with (ROOT / "pose-log-audit-metrics.csv").open(encoding="utf-8-sig", newline="") as stream:
            reference = {r["id"]: r for r in csv.DictReader(stream)}
        key = "bad/subject_005_push_up_bad_side.mp4"
        pose = json.loads((ROOT / "pose-10fps" / (key + ".json")).read_text(encoding="utf8"))
        vector = enhanced_features(pose)
        for name in NAMES:
            actual = float(pose["coverage"]) if name == "pose_coverage" else float(vector[FEATURE_NAMES.index(name)])
            self.assertAlmostEqual(actual, float(reference[key][name]), places=4)
        self.assertIn(classify(pose, load_model())["predictedLabel"], ("NORMAL", "ERROR"))

    def test_cannot_access_unknown_code_or_empty_video(self):
        from server.app import app
        client = TestClient(app)
        self.assertEqual(client.get("/internal/studio/pushup/model-status").json()["ready"], POSE_WEIGHTS.is_file())
        response = client.post("/internal/studio/pushup/analyze", content=b"",
                               headers={"Content-Type": "video/mp4"})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"], "EMPTY_VIDEO")

    def test_wrong_media_type_rejected(self):
        from server.app import app
        client = TestClient(app)
        response = client.post("/internal/studio/pushup/analyze", content=b"not a video",
                               headers={"Content-Type": "text/plain"})
        self.assertEqual(response.status_code, 415)

    def test_random_bytes_cannot_get_a_pose_prediction(self):
        from server.app import app
        client = TestClient(app)
        response = client.post("/internal/studio/pushup/analyze", content=b"not a real video",
                               headers={"Content-Type": "video/mp4"})
        self.assertEqual(response.status_code, 422 if POSE_WEIGHTS.is_file() else 503)
        if not POSE_WEIGHTS.is_file():
            self.assertEqual(response.json()["detail"], "POSE_MODEL_WEIGHTS_MISSING")

    @requires_research_data
    def test_uploaded_knee_pushup_has_strong_variation_signal(self):
        path = ROOT / "error-label-research-20261120" / "STUDIO_LIVE_TEST_20261123" / "knee-pushup-20261123-pose.json"
        pose = json.loads(path.read_text(encoding="utf8"))
        signal = knee_support_evidence(pose)
        self.assertTrue(signal["suspected"])
        self.assertEqual(signal["kneeVisibleFrames"], 57)
        self.assertFalse(signal["isFloorContactProven"])

    @requires_research_data
    def test_reference_standard_pushups_are_not_misidentified(self):
        paths = list((ROOT / "pose-10fps").glob("*/*.json"))
        self.assertGreaterEqual(len(paths), 109)
        triggered = [p.name for p in paths if knee_support_evidence(
            json.loads(p.read_text(encoding="utf8")))["suspected"]]
        self.assertEqual(triggered, [])

    def test_missing_knee_confidence_cannot_be_confirmed(self):
        video = {"samples": [{"keypoints": None} for _ in range(30)]}
        signal = knee_support_evidence(video)
        self.assertFalse(signal["suspected"])
        self.assertEqual(signal["kneeVisibleFrames"], 0)


if __name__ == "__main__":
    unittest.main()
