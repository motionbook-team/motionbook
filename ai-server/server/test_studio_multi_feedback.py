"""Multiple independently detected push-up concerns in a single video.

The simultaneous-detection fixtures are synthetic; they verify plumbing,
not model precision or the existence of human-confirmed double-error video.
"""
import unittest
from server.pushup_feedback import assemble_feedback, HIP_CODE, SHALLOW_CODE


def base_prediction(label="ERROR"):
    return {
        "predictedLabel": label,
        "errorProbability": 0.72,
        "poseCoverage": 1.0,
    }


class MultiFeedbackTests(unittest.TestCase):
    def test_both_signals_produce_two_coaching_items(self):
        result = assemble_feedback(
            base_prediction(),
            {"suspected": False},
            {"hipLowSuspected": True, "visibleFrames": 37},
            {"shallowDepthSuspected": True, "observedFrames": 37},
        )
        items = result["coachingItems"]
        self.assertEqual(len(items), 2)
        self.assertEqual([item["code"] for item in items],
                         [HIP_CODE, SHALLOW_CODE])
        self.assertEqual(result["predictedLabel"], "ERROR")
        self.assertEqual(result["coaching"]["code"], HIP_CODE)
        self.assertTrue(result["postureChecks"]["hipAlignment"]["hipLowSuspected"])
        self.assertTrue(result["postureChecks"]["shallowDepth"]["shallowDepthSuspected"])
        self.assertTrue(all(item["scope"] == "video" for item in items))
        self.assertTrue(all(item["verifiedAccuracy"] is False for item in items))

    def test_normal_model_conflict_is_not_declared_normal(self):
        result = assemble_feedback(
            base_prediction("NORMAL"), {"suspected": False},
            {"hipLowSuspected": True}, {"shallowDepthSuspected": True},
        )
        self.assertEqual(result["predictedLabel"], "REVIEW_NEEDED")
        self.assertFalse(result["classificationApplicable"])
        self.assertIsNone(result["errorProbability"])
        self.assertEqual(len(result["coachingItems"]), 2)

    def test_single_depth_and_single_hip_are_independent(self):
        hip = assemble_feedback(base_prediction(), {"suspected": False},
                                {"hipLowSuspected": True}, {"shallowDepthSuspected": False})
        depth = assemble_feedback(base_prediction(), {"suspected": False},
                                  {"hipLowSuspected": False}, {"shallowDepthSuspected": True})
        self.assertEqual([r["code"] for r in hip["coachingItems"]], [HIP_CODE])
        self.assertEqual([r["code"] for r in depth["coachingItems"]], [SHALLOW_CODE])

    def test_knee_variation_does_not_receive_inapplicable_corrections(self):
        result = assemble_feedback(
            base_prediction(), {"suspected": True},
            {"hipLowSuspected": True}, {"shallowDepthSuspected": True},
        )
        self.assertEqual(result["predictedLabel"], "UNSUPPORTED_VARIANT")
        self.assertFalse(result["classificationApplicable"])
        self.assertEqual(result["coachingItems"], [])
        self.assertIsNone(result["coaching"])
        self.assertIsNone(result["errorProbability"])

    def test_no_specific_signal_does_not_invent_form_advice(self):
        result = assemble_feedback(
            base_prediction(), {"suspected": False},
            {"hipLowSuspected": False}, {"shallowDepthSuspected": False},
        )
        self.assertEqual(result["coachingItems"], [])
        self.assertIsNone(result["coaching"])
        self.assertEqual(result["predictedLabel"], "ERROR")


if __name__ == "__main__":
    unittest.main()
