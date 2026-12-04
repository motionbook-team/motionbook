"""Regression tests of generic comparison (no GPU required)."""
import unittest
from unittest.mock import patch
from uuid import uuid4
from pathlib import Path
import tempfile

from fastapi.testclient import TestClient
from server import app as api
from server.common.align import aligned_difference
from server.common.compare import evaluate
from server.common.profile import make_profile


def frames(offset=0, moving=False, count=24):
    output = []
    for i in range(count):
        motion = (i % 8) * 10 if moving else 0
        output.append({"time": i / 5,
                       "angles": {"left_elbow": 160 + offset - motion,
                                  "right_elbow": 159 + offset - motion,
                                  "left_knee": 170 - offset,
                                  "right_knee": 169 - offset,
                                  "left_hip": 174, "right_hip": 174}})
    return output


class ComparisonTests(unittest.TestCase):
    def test_static_identical_is_100(self):
        mode, difference, score = evaluate(frames(), frames())
        self.assertEqual(mode, "STATIC")
        self.assertEqual(score, 100)
        self.assertEqual(difference, 0)

    def test_dynamic_identical_is_100(self):
        mode, difference, score = evaluate(frames(moving=True), frames(moving=True))
        self.assertEqual(mode, "DYNAMIC")
        self.assertEqual(score, 100)
        self.assertEqual(difference, 0)

    def test_different_movement_scores_lower(self):
        self.assertLess(evaluate(frames(), frames(offset=24))[2], 100)

    def test_static_dynamic_mismatch_rejected(self):
        with self.assertRaisesRegex(ValueError, "NOT_COMPARABLE"):
            evaluate(frames(), frames(moving=True))

    def test_implausible_time_alignment_rejected(self):
        with self.assertRaisesRegex(ValueError, "NOT_COMPARABLE"):
            aligned_difference(frames(), frames(count=4))

    def test_common_route_is_independent_of_exercise_analyzers(self):
        api.ROOT.mkdir(parents=True, exist_ok=True)
        reference_id, analysis_id = uuid4(), uuid4()
        profile_dir = api.ROOT / "profiles"
        profile_dir.mkdir(exist_ok=True)
        profile_path = profile_dir / f"{reference_id}.json"
        with tempfile.TemporaryDirectory(dir=api.ROOT) as tmp:
            user_video = Path(tmp) / "user.mp4"
            user_video.touch()
            profile_path.write_text("{}", encoding="utf-8")
            data = {
                "schemaVersion": 2, "analysisId": str(analysis_id),
                "referenceId": str(reference_id),
                "exerciseId": "YOGA", "analysisMode": "COMMON_COMPARISON",
                "userVideoPath": str(user_video),
                "referenceProfilePath": str(profile_path),
                "workDir": str(api.ROOT / "analysis-runs" / str(analysis_id)),
            }
            try:
                with patch("server.routers.common.run", return_value={
                    "score": 88.1, "feedback": ["Valid comparison"],
                    "confidence": 0.93, "mode": "DYNAMIC",
                    "profileVersion": 2, "differences": []
                }):
                    response = TestClient(api.app).post("/internal/analyze/common", json=data)
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(response.json()["exerciseId"], "YOGA")
                self.assertEqual(response.json()["analysisMode"], "COMMON_COMPARISON")
            finally:
                profile_path.unlink(missing_ok=True)
                Path(data["workDir"]).rmdir()

    def test_common_route_accepts_unclassified_reference(self):
        api.ROOT.mkdir(parents=True, exist_ok=True)
        reference_id, analysis_id = uuid4(), uuid4()
        profile_dir = api.ROOT / "profiles"
        profile_dir.mkdir(exist_ok=True)
        profile_path = profile_dir / f"{reference_id}.json"
        with tempfile.TemporaryDirectory(dir=api.ROOT) as tmp:
            user_video = Path(tmp) / "user.mp4"
            user_video.touch()
            profile_path.write_text("{}", encoding="utf-8")
            data = {
                "schemaVersion": 2,
                "analysisId": str(analysis_id),
                "referenceId": str(reference_id),
                "exerciseId": None,
                "analysisMode": "COMMON_COMPARISON",
                "userVideoPath": str(user_video),
                "referenceProfilePath": str(profile_path),
                "workDir": str(api.ROOT / "analysis-runs" / str(analysis_id)),
            }
            try:
                with patch("server.routers.common.run", return_value={
                    "score": 86.0,
                    "feedback": ["Valid unclassified comparison"],
                    "confidence": 0.91,
                    "mode": "DYNAMIC",
                    "profileVersion": 2,
                    "differences": [],
                }):
                    response = TestClient(api.app).post(
                        "/internal/analyze/common", json=data
                    )
                self.assertEqual(response.status_code, 200, response.text)
                self.assertIsNone(response.json()["exerciseId"])
                self.assertEqual(
                    response.json()["analysisMode"], "COMMON_COMPARISON"
                )
            finally:
                profile_path.unlink(missing_ok=True)
                Path(data["workDir"]).rmdir()

    def test_profile_and_engine_roundtrip_without_gpu(self):
        import json
        from server.common.profile import save_profile
        from server.common.engine import run
        points = [
            [0.50, 0.10, 0.99], [0.48, 0.08, 0.99], [0.52, 0.08, 0.99],
            [0.45, 0.10, 0.99], [0.55, 0.10, 0.99],
            [0.32, 0.30, 0.99], [0.68, 0.30, 0.99],
            [0.20, 0.45, 0.99], [0.80, 0.45, 0.99],
            [0.18, 0.62, 0.99], [0.82, 0.62, 0.99],
            [0.38, 0.60, 0.99], [0.62, 0.60, 0.99],
            [0.38, 0.78, 0.99], [0.62, 0.78, 0.99],
            [0.38, 0.95, 0.99], [0.62, 0.95, 0.99],
        ]
        pose = {
            "schemaVersion": 1, "model": "yolo26n-pose.pt",
            "coverage": 1.0, "aspectRatio": 16/9,
            "samples": [{"time": i / 5, "keypoints": points} for i in range(20)],
        }
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source, profile = root / "pose.json", root / "profile.json"
            source.write_text(json.dumps(pose), encoding="utf-8")
            save_profile(source, profile)
            with patch("server.common.pose.extract_user", return_value=pose):
                result = run(root / "video.mp4", profile, root)
            self.assertEqual(result["score"], 100)
            self.assertEqual(result["mode"], "STATIC")
            self.assertEqual(result["confidence"], 1.0)
            self.assertTrue(result["feedback"])

    def test_wrong_profile_reference_rejected(self):
        reference_id, analysis_id = uuid4(), uuid4()
        data = {
            "schemaVersion": 2, "analysisId": str(analysis_id),
            "referenceId": str(reference_id),
            "analysisMode": "COMMON_COMPARISON",
            "userVideoPath": str(api.ROOT / "missing.mp4"),
            "referenceProfilePath": str(api.ROOT / "profiles" / f"{uuid4()}.json"),
            "workDir": str(api.ROOT / "analysis-runs" / str(analysis_id)),
        }
        self.assertEqual(TestClient(api.app).post("/internal/analyze/common", json=data).status_code, 404)


if __name__ == "__main__":
    unittest.main()
