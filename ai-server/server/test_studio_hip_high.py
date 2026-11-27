"""Conservative hip-high detection: cohort audit is in-sample exploratory only."""
import json
import unittest
from copy import deepcopy
from pathlib import Path
from server.research_hip_high import hip_high_evidence
from server.pushup_feedback import assemble_feedback, HIP_HIGH_CODE, HIP_CODE

from server.research_test_data import RESEARCH_DATA_ROOT, requires_research_data

ROOT = RESEARCH_DATA_ROOT
DATA = ROOT / "pose-10fps"

def read(folder, number, view):
    p = DATA / folder / f"subject_{number}_push_up_{folder}_{view}.mp4.json"
    return json.loads(p.read_text(encoding="utf8"))

class HipHighChecks(unittest.TestCase):
    @requires_research_data
    def test_reviewed_pike_candidate_006(self):
        result = hip_high_evidence(read("bad", "006", "side"))
        self.assertTrue(result["hipHighSuspected"])
        self.assertLess(result["medianSignedOffset"], -0.12)

    @requires_research_data
    def test_reviewed_pike_candidate_014(self):
        result = hip_high_evidence(read("bad", "014", "diagonal"))
        self.assertTrue(result["hipHighSuspected"])

    @requires_research_data
    def test_control_good_side_and_diagonal(self):
        for args in [("good","006","side"),("good","014","diagonal"),
                     ("good","023","diagonal"),("good","005","side")]:
            with self.subTest(args=args):
                self.assertFalse(hip_high_evidence(read(*args))["hipHighSuspected"])

    @requires_research_data
    def test_all_136_video_sources_regression(self):
        cases = list(DATA.glob("*/*.json"))
        self.assertEqual(len(cases), 136)
        flagged = []
        for path in cases:
            pose = json.loads(path.read_text(encoding="utf8"))
            if hip_high_evidence(pose)["hipHighSuspected"]:
                flagged.append(path.parent.name + "/" + path.name)
        self.assertEqual(sorted(flagged), sorted([
            "bad/subject_006_push_up_bad_side.mp4.json",
            "bad/subject_014_push_up_bad_diagonal.mp4.json",
        ]))

    @requires_research_data
    def test_no_visibility_no_false_advice(self):
        pose = read("bad", "006", "side")
        for sample in pose["samples"]:
            if isinstance(sample.get("keypoints"), list):
                for index in (5, 6, 11, 12, 15, 16):
                    sample["keypoints"][index][2] = 0.01
        self.assertFalse(hip_high_evidence(pose)["hipHighSuspected"])

    @requires_research_data
    def test_pike_not_low_and_consumer_advice(self):
        pose = read("bad", "006", "side")
        high = hip_high_evidence(pose)
        self.assertTrue(high["hipHighSuspected"])
        result = assemble_feedback(
            {"predictedLabel":"NORMAL","errorProbability":0.2}, {"suspected":False},
            {"hipLowSuspected":False}, {"shallowDepthSuspected":False}, high,
        )
        self.assertEqual([x["code"] for x in result["coachingItems"]], [HIP_HIGH_CODE])
        self.assertEqual(result["predictedLabel"], "REVIEW_NEEDED")
        self.assertEqual(result["coaching"]["message"], "엉덩이를 조금 낮춰주세요.")

    def test_multiple_independent_nonexclusive_cues(self):
        result = assemble_feedback(
            {"predictedLabel":"ERROR","errorProbability":0.9},
            {"suspected":False}, {"hipLowSuspected":False},
            {"shallowDepthSuspected":True}, {"hipHighSuspected":True}
        )
        self.assertEqual([x["code"] for x in result["coachingItems"]],
            [HIP_HIGH_CODE, "SHALLOW_DEPTH_SUSPECTED"])


if __name__ == "__main__":
    unittest.main()
