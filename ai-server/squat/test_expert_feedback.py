"""Verify expert feedback from saved comparison measurements."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from compare_expert import Settings, compare_with_attempts
from expert_feedback import load_expert_feedback
from test_compare_expert import profile


class ExpertFeedbackTests(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(TemporaryDirectory()))
        self.final = root / "final-score.json"
        self.comparison = root / "expert-comparison.json"
        self.final.write_text(json.dumps({
            "status": "calculated", "common_attempt_ids": ["0:10:20", "30:40:50"],
        }), encoding="utf-8")
        user = profile(torso=-30)
        user["attempt_alignment"] = {"source": "sample", "attempts": [
            {"id": "0:10:20", "kind": "completed", "completed_repetition": 1},
            {"id": "30:40:50", "kind": "shallow", "profile": profile(torso=-30, depth=0.3)["repetitions"][0]},
            {"id": "60:70:80", "kind": "shallow", "profile": profile(torso=-10, depth=0.7)["repetitions"][0]},
        ]}
        self.data = compare_with_attempts(profile(), user, "right", "left", Settings())

    def describe(self):
        self.comparison.write_text(json.dumps(self.data), encoding="utf-8")
        return load_expert_feedback(self.final)

    def test_only_common_completed_and_shallow_attempts_and_mirrored_torso(self):
        messages = self.describe()
        self.assertEqual(len(messages), 4)
        self.assertTrue(all(message.startswith("전문가 비교 · ") for message in messages))
        self.assertIn("상체 기울기 유사도 100.0점", messages[1])
        self.assertIn("하강 0.0°, 상승 0.0°", messages[1])
        self.assertIn("평균 10.0%", messages[2])

    def test_unusable_samples_do_not_generate_metric_feedback(self):
        for attempt in self.data["attempt_alignment"]["attempts"][:2]:
            attempt["items"]["knee_angle"]["valid"] = False
            attempt["pairs"][0]["items"]["torso_tilt"]["phases"]["descent"]["mean_absolute_error_deg"] = None
        messages = self.describe()
        self.assertEqual(len(messages), 2)
        self.assertIn("깊이 유사도", messages[0])
        self.assertIn("타이밍 유사도", messages[1])

    def test_invalid_and_missing_optional_artifacts_leave_feedback_empty(self):
        self.assertEqual(load_expert_feedback(self.final), [])
        for content in ("not json", "[]", '{"attempt_alignment":{}}'):
            self.comparison.write_text(content, encoding="utf-8")
            self.assertEqual(load_expert_feedback(self.final), [])

    def test_withheld_has_no_expert_feedback(self):
        self.final.write_text('{"status":"withheld"}', encoding="utf-8")
        self.assertEqual(self.describe(), [])


if __name__ == "__main__":
    unittest.main()
