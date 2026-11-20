"""Tests for offline diagnostics, including input immutability."""
from copy import deepcopy
import unittest
from diagnose_merged_reps import diagnose


class MergeDiagnosticTests(unittest.TestCase):
    def check(self, angles):
        samples = [(i / 15, "complete", {"left": (a, .9) if a is not None else None})
                   for i, a in enumerate(angles)]
        report = {"selected_side": "left", "total_repetitions": 1,
                  "repetitions": [{"start_seconds": 0,
                                   "completed_seconds": (len(angles) - 1) / 15}]}
        before = deepcopy((samples, report))
        result = diagnose(samples, report)
        self.assertEqual((samples, report), before)
        return result

    def test_normal_rep(self):
        self.assertEqual(self.check([130]*3 + [90]*5 + [170]*4)
                         ["suspected_interval_count"], 0)

    def test_bottom_bounce(self):
        self.assertEqual(self.check([90]*4 + [110]*4 + [90]*4 + [170]*4)
                         ["suspected_interval_count"], 0)

    def test_two_bottoms_with_incomplete_standing(self):
        r = self.check([90]*4 + [150]*3 + [159]*3 + [150]*3 + [90]*4)
        rise = r["suspected_intervals"][0]["intermediate_rises"][0]
        self.assertEqual(rise["max_knee_deg"], 159)
        self.assertEqual(rise["standing_hold_seconds"], 0)
        self.assertFalse(rise["standing_confirmed"])

    def test_brief_standing_hold(self):
        r = self.check([90]*4 + [150]*3 + [161]*2 + [150]*3 + [90]*4)
        rise = r["suspected_intervals"][0]["intermediate_rises"][0]
        self.assertAlmostEqual(rise["standing_hold_seconds"], 1/15, places=6)

    def test_missing_data_does_not_supply_hold(self):
        r = self.check([90]*4 + [150, None, 150, None, 150] + [90]*4)
        self.assertEqual(r["suspected_interval_count"], 0)


if __name__ == "__main__":
    unittest.main()
