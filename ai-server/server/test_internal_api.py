"""Regression tests for the private FastAPI contract and push-up scoring."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient

from server import app as api
from server.analyzers.pushup import PushupError, evaluate, repetition_metrics

client = TestClient(api.app)


def request_data():
    analysis_id = str(uuid4())
    return {
        "schemaVersion": 1,
        "analysisId": analysis_id,
        "exerciseId": "PUSHUP",
        "referenceId": str(uuid4()),
        "userVideoPath": str(api.ROOT / "placeholder" / "user.mp4"),
        "referenceVideoPath": str(api.ROOT / "placeholder" / "reference.mp4"),
        "workDir": str(api.ROOT / "analysis-runs" / analysis_id),
    }


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        api.ROOT.mkdir(parents=True, exist_ok=True)

    def test_health(self):
        self.assertEqual(client.get("/internal/health").json(),
                         {"status": "ok", "schemaVersion": 1})

    def test_unknown_and_missing_analyzer(self):
        data = request_data()
        data["exerciseId"] = "bad yoga"
        self.assertEqual(client.post("/internal/analyze", json=data).status_code, 422)
        data["exerciseId"] = "YOGA"
        self.assertEqual(client.post("/internal/analyze", json=data).status_code, 503)
        data["exerciseId"] = "PLANK"
        result = client.post("/internal/analyze", json=data)
        self.assertEqual(result.status_code, 503)
        self.assertEqual(result.json()["code"], "MODEL_UNAVAILABLE")

    def test_invalid_json(self):
        data = request_data()
        data["schemaVersion"] = 2
        result = client.post("/internal/analyze", json=data)
        self.assertEqual(result.status_code, 422)
        self.assertEqual(result.json()["code"], "INVALID_INPUT")

    def test_escape_root_rejected(self):
        data = request_data()
        data["userVideoPath"] = str(api.ROOT.parent / "user.mp4")
        result = client.post("/internal/analyze", json=data)
        self.assertEqual(result.status_code, 422)
        self.assertEqual(result.json()["code"], "INVALID_INPUT")

    def run_with_video_files(self, adapter, exercise="PUSHUP"):
        # Never create or delete files in a shared user's recording folder.
        with tempfile.TemporaryDirectory(dir=api.ROOT) as scratch:
            base = Path(scratch)
            user_video, reference_video = base / "user.mp4", base / "reference.mp4"
            user_video.touch()
            reference_video.touch()
            data = request_data()
            data["exerciseId"] = exercise
            data["userVideoPath"] = str(user_video)
            data["referenceVideoPath"] = str(reference_video)
            with patch.dict(api.ANALYZERS, {exercise: adapter}):
                result = client.post("/internal/analyze", json=data)
            Path(data["workDir"]).rmdir()
            return result, data

    def test_adapter_response(self):
        result, data = self.run_with_video_files(
            lambda _body: {"score": 83.5, "feedback": ["정상 결과"]})
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(result.json(), {
            "schemaVersion": 1, "analysisId": data["analysisId"], "exerciseId": "PUSHUP",
            "score": 83.5, "feedback": ["정상 결과"],
        })

    def test_new_exercise_can_be_registered_without_changing_router(self):
        result, _data = self.run_with_video_files(
            lambda _body: {"score": 75, "feedback": ["확장 종목 테스트"]},
            exercise="BURPEE")
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(result.json()["exerciseId"], "BURPEE")
        self.assertNotIn("squatDetails", result.json())

    def test_no_score_when_not_comparable(self):
        def fail(_body):
            raise PushupError("NOT_COMPARABLE", "반복 없음")
        result, _data = self.run_with_video_files(fail)
        self.assertEqual(result.status_code, 422)
        self.assertEqual(result.json()["code"], "NOT_COMPARABLE")

    def test_out_of_range_score_rejected(self):
        result, _data = self.run_with_video_files(
            lambda _body: {"score": 150, "feedback": ["무효"]})
        self.assertEqual(result.status_code, 500)
        self.assertEqual(result.json()["code"], "ANALYSIS_ERROR")


class PushupTests(unittest.TestCase):
    def test_full_repetition_required(self):
        frames = lambda degrees: [(i / 5, elbow, 175) for i, elbow in enumerate(degrees)]
        self.assertEqual(len(repetition_metrics(frames(
            [165, 160, 139, 110, 105, 119, 145, 168]))), 1)
        self.assertEqual(len(repetition_metrics(frames([166] * 16))), 0)

    def test_same_reference_is_100(self):
        metrics = {"depth": 98, "extension": 169, "alignment": 173, "range": 71}
        score, feedback = evaluate(metrics, dict(metrics))
        self.assertEqual(score, 100)
        self.assertTrue(feedback)

    def test_shallow_repetition_lower_than_reference(self):
        reference = {"depth": 95, "extension": 165, "alignment": 170, "range": 70}
        user = {**reference, "depth": 123, "range": 42}
        score, feedback = evaluate(user, reference)
        self.assertLess(score, 100)
        self.assertTrue(any("덜 굽혀" in text for text in feedback))


if __name__ == "__main__":
    unittest.main()
