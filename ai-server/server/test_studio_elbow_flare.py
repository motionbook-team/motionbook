"""Exploratory strong elbow flare check with original recorded candidates."""
import json
import unittest
from copy import deepcopy
from pathlib import Path

from server.research_elbow_flare import elbow_flare_evidence
from server.pushup_feedback import assemble_feedback

from server.research_test_data import RESEARCH_POSE_DIR, requires_research_data

ROOT = RESEARCH_POSE_DIR
def load(folder,number,view):
    path=ROOT/folder/f"subject_{number}_push_up_{folder}_{view}.mp4.json"
    return json.loads(path.read_text(encoding="utf8"))


class FlareChecks(unittest.TestCase):
    @requires_research_data
    def test_reviewed_extreme_front_candidate(self):
        evidence=elbow_flare_evidence(load("bad","020","front"))
        self.assertTrue(evidence["extremeElbowFlareSuspected"])
        self.assertGreater(evidence["extremeBentFrameFraction"],.65)
        self.assertGreater(evidence["medianOutwardElbowOffset"],1.2)

    @requires_research_data
    def test_same_person_good_front_not_flagged(self):
        evidence=elbow_flare_evidence(load("good","020","front"))
        self.assertFalse(evidence["extremeElbowFlareSuspected"])

    @requires_research_data
    def test_control_with_wide_arm_positions_not_flagged(self):
        for args in [("good","001","front"),("bad","003","front"),
                     ("bad","007","diagonal"),("bad","011","side")]:
            with self.subTest(args=args):
                self.assertFalse(elbow_flare_evidence(load(*args))["extremeElbowFlareSuspected"])

    @requires_research_data
    def test_stress_cohort_all_136(self):
        paths=list(ROOT.glob("*/*.json"))
        self.assertEqual(len(paths),136)
        hits=[p for p in paths if elbow_flare_evidence(
            json.loads(p.read_text(encoding="utf8")))["extremeElbowFlareSuspected"]]
        self.assertEqual([p.name for p in hits],["subject_020_push_up_bad_front.mp4.json"])

    @requires_research_data
    def test_missing_arm_joints_do_not_trigger(self):
        pose=load("bad","020","front")
        for sample in pose["samples"]:
            if isinstance(sample.get("keypoints"), list):
                for i in (5,6,7,8,9,10,11,12):
                    sample["keypoints"][i][2]=0
        self.assertFalse(elbow_flare_evidence(pose)["extremeElbowFlareSuspected"])

    def test_coaching_can_be_combined_without_discarding_others(self):
        base={"predictedLabel":"NORMAL","errorProbability":.1}
        result=assemble_feedback(
            base,{"suspected":False},{"hipLowSuspected":True},
            {"shallowDepthSuspected":True},{"hipHighSuspected":False},
            {"extremeElbowFlareSuspected":True})
        self.assertEqual(len(result["coachingItems"]),3)
        self.assertEqual([x["code"] for x in result["coachingItems"]],
            ["HIP_LOW_SUSPECTED","SHALLOW_DEPTH_SUSPECTED","ELBOW_FLARE_SUSPECTED"])
        self.assertEqual(result["predictedLabel"],"REVIEW_NEEDED")

    @requires_research_data
    def test_side_view_inability_is_not_reported_as_clear(self):
        evidence=elbow_flare_evidence(load("bad","011","side"))
        self.assertFalse(evidence["extremeElbowFlareSuspected"])
        self.assertEqual(evidence["assessmentStatus"],"UNASSESSABLE")
        self.assertEqual(evidence["unassessableReason"],"NOT_FRONT_ORIENTED")
        result=assemble_feedback({"predictedLabel":"NORMAL","errorProbability":.1},
            {"suspected":False},{"hipLowSuspected":False},
            {"shallowDepthSuspected":False},{"hipHighSuspected":False},evidence)
        self.assertTrue(result["assessmentIncomplete"])
        self.assertEqual(result["assessmentLimitations"][0]["code"],"ELBOW_FLARE_UNASSESSABLE")
        self.assertEqual(result["predictedLabel"],"NORMAL")
        self.assertFalse(result["coachingItems"])

    @requires_research_data
    def test_front_good_video_can_really_be_assessed(self):
        evidence=elbow_flare_evidence(load("good","020","front"))
        self.assertEqual(evidence["assessmentStatus"],"ASSESSED")
        self.assertIsNone(evidence["unassessableReason"])
        self.assertFalse(evidence["extremeElbowFlareSuspected"])

    def test_knee_variant_excludes_flare_coaching(self):
        result=assemble_feedback({"predictedLabel":"ERROR","errorProbability":.9},
            {"suspected":True},{"hipLowSuspected":False},
            {"shallowDepthSuspected":False},{"hipHighSuspected":False},
            {"extremeElbowFlareSuspected":True})
        self.assertEqual(result["coachingItems"],[])
        self.assertEqual(result["predictedLabel"],"UNSUPPORTED_VARIANT")


if __name__=="__main__":unittest.main()
