"""HTTP contract tests for the registered squat adapter without running YOLO."""

from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient

from server import app as api
from server.analyzers import pushup, squat


class SquatApiTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(TemporaryDirectory())).resolve()
        self.enterContext(patch.object(api, "ROOT", self.root))
        self.client = self.enterContext(TestClient(api.app))
        self.runner = self.enterContext(patch.object(squat, "run_analysis"))
        self.reader = self.enterContext(patch.object(squat, "load_squat_result"))
        self.details = self.enterContext(patch.object(squat, "load_squat_details"))
        self.details.return_value = {
            "finalScore": 87.65, "basicScore": 90, "expertScore": 85.3,
            "repetitions": {"completed": 9, "shallow": 0, "incomplete": 0},
            "feedback": {"strengths": ["좋은 자세"], "improvements": ["개선 안내"],
                         "tips": [], "expertComparison": []},
        }
        self.analysis_id = str(uuid4())
        self.work_dir = self.root / "analysis-runs" / self.analysis_id
        self.final_path = self.work_dir / "squat" / "final-score.json"
        for name in ("user.mp4", "reference.mp4", "profile.json"):
            (self.root / name).touch()
        self.data = {
            "schemaVersion": 1,
            "analysisId": self.analysis_id,
            "exerciseId": "SQUAT",
            "referenceId": str(uuid4()),
            "userVideoPath": str(self.root / "user.mp4"),
            "referenceVideoPath": str(self.root / "reference.mp4"),
            "referenceProfilePath": str(self.root / "profile.json"),
            "workDir": str(self.work_dir),
            "options": {"expertFacing": "left", "userFacing": "right"},
        }
        self.runner.return_value = self.final_path
        self.reader.return_value = {
            "status": "calculated",
            "final_score": 87.65,
            "feedback": {"good": ["좋은 자세"], "improve": ["개선 안내"], "tip": []},
        }

    def test_registered_adapters_and_health(self):
        self.assertIs(api.ANALYZERS["PUSHUP"], pushup.run)
        self.assertIs(api.ANALYZERS["SQUAT"], squat.run)
        response = self.client.get("/internal/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok", "schemaVersion": 1})

    def test_squat_dispatches_to_registered_adapter(self):
        response = self.client.post("/internal/analyze", json=self.data)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {
            "schemaVersion": 1,
            "analysisId": self.analysis_id,
            "exerciseId": "SQUAT",
            "score": 87.65,
            "feedback": ["좋은 자세", "개선 안내"],
            "squatDetails": self.details.return_value,
        })
        self.assertTrue(self.work_dir.is_dir())
        self.assertFalse(self.final_path.parent.exists())
        self.runner.assert_called_once_with(
            video=self.root / "user.mp4",
            expert_profile=self.root / "profile.json",
            expert_facing="left",
            user_facing="right",
            output_dir=self.final_path.parent,
        )
        self.reader.assert_called_once_with(self.final_path)

    def test_expert_feedback_follows_existing_feedback(self):
        self.reader.return_value["feedback"]["tip"] = ["기존 팁"]
        self.details.return_value["feedback"]["expertComparison"] = ["전문가 비교 · 무릎 각도 안내"]
        response = self.client.post("/internal/analyze", json=self.data)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["score"], 87.65)
        self.assertEqual(response.json()["feedback"], [
            "좋은 자세", "개선 안내", "기존 팁", "전문가 비교 · 무릎 각도 안내",
        ])
        self.details.assert_called_once_with(self.final_path)

    def test_invalid_details_use_existing_analysis_error_response(self):
        self.details.side_effect = squat.SquatResultFormatError("invalid detail")
        response = self.client.post("/internal/analyze", json=self.data)
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json()["code"], "ANALYSIS_ERROR")
        self.assertNotIn("score", response.json())

    def assert_automatic_facing_request(self, expert, user):
        response = self.client.post("/internal/analyze", json=self.data)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["score"], 87.65)
        self.assertEqual(response.json()["feedback"], ["좋은 자세", "개선 안내"])
        self.runner.assert_called_once()
        self.assertEqual(self.runner.call_args.kwargs["expert_facing"], expert)
        self.assertEqual(self.runner.call_args.kwargs["user_facing"], user)

    def test_without_options_uses_automatic_directions(self):
        self.data.pop("options")
        self.assert_automatic_facing_request(None, None)

    def test_only_expert_direction_overrides_automatic_value(self):
        self.data["options"] = {"expertFacing": "left"}
        self.assert_automatic_facing_request("left", None)

    def test_only_user_direction_overrides_automatic_value(self):
        self.data["options"] = {"userFacing": "right"}
        self.assert_automatic_facing_request(None, "right")

    def test_explicit_invalid_direction_is_an_input_error(self):
        self.data["options"] = {"userFacing": None}
        response = self.client.post("/internal/analyze", json=self.data)
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["code"], "INVALID_INPUT")
        self.assertFalse(response.json()["retryable"])
        self.runner.assert_not_called()

    def test_automatic_facing_withheld_uses_common_error_response(self):
        self.data.pop("options")
        self.reader.return_value.update(status="withheld", final_score=None)
        response = self.client.post("/internal/analyze", json=self.data)
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["code"], "NOT_COMPARABLE")
        self.assertFalse(response.json()["retryable"])
        self.assertNotIn("score", response.json())


if __name__ == "__main__":
    unittest.main()
