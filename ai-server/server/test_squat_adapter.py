"""실제 영상과 모델을 실행하지 않고 스쿼트 어댑터의 동작을 검증합니다."""

from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from server.analyzers import squat


class MockFailure(Exception):
    def __init__(self, status, code, message, retryable=False):
        super().__init__(message)
        self.status = status
        self.code = code
        self.retryable = retryable


class SquatAdapterTests(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(TemporaryDirectory()))
        profile = root / "profile.json"
        profile.touch()
        self.request = SimpleNamespace(
            userVideoPath=root / "user.mp4",
            referenceProfilePath=profile,
            referencePosePath=root / "pose.json",
            workDir=root,
            options={"expertFacing": "right", "userFacing": "left"},
        )
        self.runner = self.enterContext(patch.object(squat, "run_analysis"))
        self.reader = self.enterContext(patch.object(squat, "load_squat_result"))
        self.details = self.enterContext(patch.object(squat, "load_squat_details"))
        self.details.return_value = {"finalScore": 87.65, "feedback": {"expertComparison": []}}
        # 공통 Failure 생성자 규격을 모의하여 FastAPI 설치 없이 확인합니다.
        self.enterContext(patch.dict(sys.modules, {"server.app": SimpleNamespace(Failure=MockFailure)}))
        self.runner.return_value = root / "squat" / "final-score.json"
        self.reader.return_value = {
            "status": "calculated",
            "final_score": 87.65,
            "feedback": {"good": ["잘한 점"], "improve": ["개선할 점"], "tip": ["다음 팁", " "]},
        }

    def assert_failure(self, status, code):
        with self.assertRaises(MockFailure) as caught:
            squat.run(self.request)
        self.assertEqual((caught.exception.status, caught.exception.code), (status, code))
        self.assertFalse(caught.exception.retryable)

    def test_success_uses_new_child_directory_and_flattens_feedback(self):
        output = self.request.workDir / "squat"
        self.assertFalse(output.exists())
        self.assertEqual(squat.run(self.request), {
            "score": 87.65, "feedback": ["잘한 점", "개선할 점", "다음 팁"],
            "squatDetails": self.details.return_value,
        })
        self.runner.assert_called_once_with(
            video=self.request.userVideoPath,
            expert_profile=self.request.referenceProfilePath,
            expert_facing="right",
            user_facing="left",
            output_dir=output,
        )
        self.reader.assert_called_once_with(self.runner.return_value)
        self.details.assert_called_once_with(self.runner.return_value)

    def test_accepts_reversed_directions_and_valid_zero(self):
        self.request.options = {"expertFacing": "left", "userFacing": "right"}
        self.reader.return_value["final_score"] = 0
        self.assertEqual(squat.run(self.request)["score"], 0)
        self.assertEqual(self.runner.call_args.kwargs["expert_facing"], "left")
        self.assertEqual(self.runner.call_args.kwargs["user_facing"], "right")

    def test_withheld_becomes_not_comparable(self):
        self.reader.return_value.update(status="withheld", final_score=None)
        self.assert_failure(422, "NOT_COMPARABLE")
        self.details.assert_not_called()

    def test_pose_file_does_not_substitute_for_missing_profile(self):
        self.request.referencePosePath.touch()
        self.request.referenceProfilePath = None
        self.assert_failure(422, "INVALID_INPUT")
        self.runner.assert_not_called()

    def test_profile_path_must_exist(self):
        self.request.referenceProfilePath.unlink()
        self.assert_failure(404, "FILE_NOT_FOUND")
        self.runner.assert_not_called()

    def test_omitted_facing_is_passed_as_none(self):
        for options, expert, user in (
            ({}, None, None),
            ({"expertFacing": "left"}, "left", None),
            ({"userFacing": "right"}, None, "right"),
        ):
            with self.subTest(options=options):
                self.request.options = options
                self.assertEqual(squat.run(self.request)["score"], 87.65)
                self.assertEqual(self.runner.call_args.kwargs["expert_facing"], expert)
                self.assertEqual(self.runner.call_args.kwargs["user_facing"], user)

    def test_explicit_invalid_facing_is_rejected_before_analysis(self):
        for options in ({"expertFacing": "front"}, {"userFacing": "up"}, {"expertFacing": None}):
            with self.subTest(options=options):
                self.request.options = options
                self.assert_failure(422, "INVALID_INPUT")
        self.runner.assert_not_called()

    def test_pipeline_failure_is_distinct_from_withheld(self):
        self.runner.side_effect = squat.AnalysisError("extract_pose", "failed")
        self.assert_failure(500, "ANALYSIS_ERROR")
        self.reader.assert_not_called()

    def test_unreadable_result_is_an_analysis_error(self):
        for error in (FileNotFoundError(), squat.SquatResultFormatError("bad result")):
            with self.subTest(error=error):
                self.reader.side_effect = error
                self.assert_failure(500, "ANALYSIS_ERROR")

    def test_empty_feedback_does_not_produce_success(self):
        self.reader.return_value["feedback"] = {"good": [], "improve": [" "], "tip": []}
        self.assert_failure(500, "ANALYSIS_ERROR")


if __name__ == "__main__":
    unittest.main()
