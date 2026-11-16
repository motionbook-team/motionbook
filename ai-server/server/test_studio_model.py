import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from server.app import app
from server.studio_features import FEATURE_NAMES, features_from_pose


class StudioModelTest(unittest.TestCase):
    def test_feature_vector_deterministic_and_validated(self):
        samples = []
        for index in range(16):
            points = [[round(0.05 + i * 0.035, 4),
                       round(0.08 + ((i * 3 + index % 4) % 11) * 0.07, 4),
                       0.95] for i in range(17)]
            samples.append({"time": index / 10, "keypoints": points, "visibleCore": 12})
        pose = {"schemaVersion": 1, "samples": samples,
                "aspectRatio": 16 / 9, "videoDurationSeconds": 1.6}
        features, coverage = features_from_pose(pose)
        self.assertEqual(len(features), len(FEATURE_NAMES))
        self.assertEqual(coverage, 1)
        self.assertEqual(features, features_from_pose(pose)[0])

    def test_unregistered_models_never_return_fake_prediction(self):
        client = TestClient(app)
        with tempfile.TemporaryDirectory() as root, patch("server.studio_models.ROOT", Path(root)):
            response = client.get("/internal/studio/models")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(response.json()), 3)
            self.assertTrue(all(not x["ready"] for x in response.json()))
            result = client.post("/internal/analyze/model", json={
                "schemaVersion": 1,
                "analysisId": str(uuid4()),
                "exerciseId": "SQUAT",
                "userVideoPath": str(Path(root) / "missing.mp4"),
                "workDir": str(Path(root) / "work"),
            })
            self.assertEqual(result.status_code, 503)
            self.assertEqual(result.json()["code"], "MODEL_UNAVAILABLE")


    def test_registered_xgboost_model_uses_real_booster(self):
        import json
        import numpy as np
        import xgboost as xgb
        from server.studio_models import model_status, predict
        matrix = np.array(
            [[i / 20.0] * len(FEATURE_NAMES) for i in range(12)],
            dtype="float32",
        )
        dataset = xgb.DMatrix(matrix, label=np.array([i % 2 for i in range(12)]),
                              feature_names=list(FEATURE_NAMES))
        model = xgb.train(
            {"objective": "multi:softprob", "num_class": 2,
             "max_depth": 2, "nthread": 1},
            dataset, num_boost_round=3,
        )
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root) / "SQUAT"
            folder.mkdir()
            model.save_model(folder / "model.json")
            (folder / "manifest.json").write_text(json.dumps({
                "exerciseId": "SQUAT", "modelFamily": "XGBOOST",
                "modelVersion": "unit-test", "featureSchema": "pose-summary-v1",
                "featureNames": list(FEATURE_NAMES),
                "cameraView": "SIDE", "classes": ["NORMAL", "SHALLOW_DEPTH"],
            }), encoding="utf-8")
            with patch("server.studio_models.ROOT", Path(root)):
                status = model_status()
                self.assertTrue(next(x for x in status if x["exerciseId"] == "SQUAT")["ready"])
                response = predict("SQUAT", [0.1] * len(FEATURE_NAMES))
                self.assertEqual(response["modelVersion"], "unit-test")
                self.assertIn(response["predictedLabel"], ("NORMAL", "SHALLOW_DEPTH"))
                self.assertLessEqual(response["confidence"], 1.0)


if __name__ == "__main__":
    unittest.main()
