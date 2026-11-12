"""스쿼트 결과 변환과 입력 오류 처리를 검증합니다."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from load_squat_result import SquatResultFormatError, load_squat_details, load_squat_result
from unittest.mock import patch


class LoadSquatResultTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        self.final_path = root / "final-score.json"
        self.basic_path = root / "basic-score.json"
        # 기존 Bad 009와 Good 021 결과에서 변환에 필요한 필드만 사용합니다.
        self.final = {"status": "calculated", "final_score": 51.939011750000006, "reasons": []}
        self.feedback = {
            "good": ["1회차 · 상체 기울기가 동작 중 비교적 일정한 흐름으로 변했어요."],
            "improve": ["1회차 · 가장 낮은 구간에서도 허벅지가 목표 수평 범위보다 위에 있었어요."],
            "tip": ["측면 영상에서 가장 낮은 구간의 허벅지 기울기를 확인해 보세요."],
        }
        self.write_json(self.final_path, self.final)
        self.write_json(self.basic_path, {"feedback": self.feedback})

    @staticmethod
    def write_json(path, data):
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")

    def test_calculated_result_preserves_score_and_feedback(self):
        self.assertEqual(load_squat_result(self.final_path), {**self.final, "feedback": self.feedback})

    def test_withheld_preserves_null_reasons_and_empty_feedback(self):
        final = {
            "status": "withheld",
            "final_score": None,
            "reasons": ["invalid_or_missing_basic_score", "basic_score_unavailable",
                        "no_comparison_candidates", "no_common_scored_attempts"],
        }
        feedback = {"good": [], "improve": [], "tip": []}
        self.write_json(self.final_path, final)
        self.write_json(self.basic_path, {"feedback": feedback})
        self.assertEqual(load_squat_result(self.final_path), {**final, "feedback": feedback})

    def test_missing_files_report_the_missing_path(self):
        for path in (self.final_path, self.basic_path):
            with self.subTest(path=path.name):
                contents = path.read_bytes()
                path.unlink()
                with self.assertRaises(FileNotFoundError) as caught:
                    load_squat_result(self.final_path)
                self.assertEqual(Path(caught.exception.filename), path)
                path.write_bytes(contents)

    def test_invalid_json_reports_the_file(self):
        for path in (self.final_path, self.basic_path):
            with self.subTest(path=path.name):
                contents = path.read_bytes()
                path.write_text("{", encoding="utf-8")
                with self.assertRaisesRegex(SquatResultFormatError, path.name):
                    load_squat_result(self.final_path)
                path.write_bytes(contents)

    def test_missing_score_and_invalid_status_score_combinations(self):
        for final in (
            {"status": "withheld", "reasons": []},
            {**self.final, "status": "unknown"},
            {**self.final, "status": "withheld"},
            {**self.final, "final_score": None},
            {**self.final, "final_score": True},
            {**self.final, "final_score": float("nan")},
            {**self.final, "final_score": 101},
            {**self.final, "reasons": "invalid"},
        ):
            with self.subTest(final=final):
                self.write_json(self.final_path, final)
                with self.assertRaises(SquatResultFormatError):
                    load_squat_result(self.final_path)

    def test_invalid_feedback_reports_the_field(self):
        for feedback in ({"good": [], "improve": []}, {**self.feedback, "tip": [1]}):
            with self.subTest(feedback=feedback):
                self.write_json(self.basic_path, {"feedback": feedback})
                with self.assertRaisesRegex(SquatResultFormatError, r"feedback\.tip"):
                    load_squat_result(self.final_path)

    def test_details_use_common_scores_counts_and_separate_feedback(self):
        self.write_json(self.final_path, {
            **self.final, "basic_score": 70, "expert_score": 77,
            "common_basic_score": 71.095, "common_expert_score": 32.783,
        })
        self.write_json(self.final_path.with_name("reps.json"), {
            "total_repetitions": 1,
            "attempt_detection": {"shallow_attempt_count": 16, "incomplete_attempt_count": 1},
        })
        comparison = ["전문가 비교 · 무릎 각도", "전문가 비교 · 상체 기울기",
                      "전문가 비교 · 깊이", "전문가 비교 · 타이밍"]
        with patch("load_squat_result.load_expert_feedback", return_value=comparison) as describe:
            details = load_squat_details(self.final_path)
        self.assertEqual(details, {
            "finalScore": self.final["final_score"], "basicScore": 71.095, "expertScore": 32.783,
            "repetitions": {"completed": 1, "shallow": 16, "incomplete": 1},
            "feedback": {"strengths": self.feedback["good"], "improvements": self.feedback["improve"],
                         "tips": self.feedback["tip"], "expertComparison": comparison},
        })
        describe.assert_called_once_with(self.final_path)
        self.assertEqual(load_squat_result(self.final_path), {**self.final, "feedback": self.feedback})

    def test_details_omit_missing_values_and_keep_saved_null_or_zero(self):
        self.write_json(self.final_path, {
            "status": "withheld", "final_score": None, "reasons": ["no_common_scored_attempts"],
            "basic_score": 80, "expert_score": 90, "common_expert_score": None,
        })
        details = load_squat_details(self.final_path)
        self.assertIsNone(details["finalScore"])
        self.assertIsNone(details["expertScore"])
        self.assertNotIn("basicScore", details)
        self.assertNotIn("repetitions", details)
        self.assertEqual(details["feedback"]["expertComparison"], [])
        self.write_json(self.final_path.with_name("reps.json"), {"total_repetitions": 0})
        self.assertEqual(load_squat_details(self.final_path)["repetitions"], {"completed": 0})

    def test_invalid_detail_values_are_rejected(self):
        self.write_json(self.final_path, {**self.final, "common_basic_score": True})
        with self.assertRaisesRegex(SquatResultFormatError, "common_basic_score"):
            load_squat_details(self.final_path)
        self.write_json(self.final_path, self.final)
        self.write_json(self.final_path.with_name("reps.json"), {
            "attempt_detection": {"incomplete_attempt_count": -1},
        })
        with self.assertRaisesRegex(SquatResultFormatError, "incomplete_attempt_count"):
            load_squat_details(self.final_path)

    def test_calculated_zero_is_valid(self):
        self.write_json(self.final_path, {**self.final, "final_score": 0})
        self.assertEqual(load_squat_result(self.final_path)["final_score"], 0)


if __name__ == "__main__":
    unittest.main()
