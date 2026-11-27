"""Regression checks for final four experimental push-up cue families."""
import json, math
import unittest
from copy import deepcopy
from pathlib import Path
from server.research_elbow_tuck import elbow_tuck_evidence
from server.research_head_alignment import head_alignment_evidence
from server.research_arm_asymmetry import arm_asymmetry_evidence
from server.research_lower_body_only import lower_body_only_evidence
from server.pushup_feedback import CUES, CHECKS, assemble_feedback

from server.research_test_data import RESEARCH_POSE_DIR, requires_research_data

ROOT = RESEARCH_POSE_DIR


def load(folder,subject,view):
    p=ROOT/folder/f"subject_{subject}_push_up_{folder}_{view}.mp4.json"
    return json.loads(p.read_text(encoding="utf8"))


def kp():
    return [[.5,.5,.01] for _ in range(17)]


def synthetic_hip_only():
    samples=[]
    for i in range(80):
        p=kp()
        shift=.10*math.sin(i*math.pi/8)
        for s,e,w,h,a,off in (
            (5,7,9,11,15,0.),
            (6,8,10,12,16,.02),
        ):
            p[s]=[.20,.30+off,.99]
            p[e]=[.20,.45+off,.99]
            p[w]=[.20,.60+off,.99]
            p[h]=[.50,.32+off+shift,.99]
            p[a]=[.85,.32+off,.99]
        samples.append({"time":i*.1,"keypoints":p})
    return {"samples":samples,"aspectRatio":1.0}


def synthetic_asymmetry():
    samples=[]
    for i in range(60):
        p=kp()
        for sh,e,w,hip,ank,side,ang in (
            (5,7,9,11,15,-1,75+20*math.sin(i*math.pi/12)),
            (6,8,10,12,16,1,155+15*math.sin(i*math.pi/12)),
        ):
            x=.2 if side==-1 else .8
            p[sh]=[x,.30,.99]
            ex=x+(-side)*.05
            ey=.45
            p[e]=[ex,ey,.99]
            p[hip]=[x+.1*(-side),.60,.99]
            p[ank]=[x+.1*(-side),.90,.99]
            ux,uy=(x-ex),(.30-ey)
            norm=math.hypot(ux,uy)
            ux/=norm;uy/=norm
            theta=math.radians(ang)
            # rotate elbow->shoulder vector to a target bend.
            vx=ux*math.cos(theta)-uy*math.sin(theta)*side
            vy=ux*math.sin(theta)*side+uy*math.cos(theta)
            p[w]=[ex+.18*vx,ey+.18*vy,.99]
        samples.append({"time":i*.1,"keypoints":p})
    return {"samples":samples,"aspectRatio":1.0}


def synthetic_head_forward():
    samples=[]
    for i in range(50):
        p=kp()
        p[0]=[.065,.49,.99]
        for sh,hip,ank,off in ((5,11,15,0.),(6,12,16,.01)):
            p[sh]=[.25,.40+off,.99]
            p[hip]=[.50,.42+off,.99]
            p[ank]=[.85,.44+off,.99]
        samples.append({"time":i*.1,"keypoints":p})
    return {"samples":samples,"aspectRatio":1.0}


class RemainingFormTests(unittest.TestCase):
    def test_all_eight_categories_have_unique_definitions(self):
        self.assertEqual(len(CUES),8)
        self.assertEqual(len(CHECKS),8)
        self.assertEqual(len({c["code"] for c in CUES}),8)

    @requires_research_data
    def test_tucked_elbow_reviewed_actual_pair(self):
        self.assertTrue(elbow_tuck_evidence(load("bad","002","diagonal"))["elbowTuckedSuspected"])
        self.assertFalse(elbow_tuck_evidence(load("good","002","diagonal"))["elbowTuckedSuspected"])

    @requires_research_data
    def test_tuck_136_cohort_does_not_spam(self):
        hits=[]
        for p in ROOT.glob("*/*.json"):
            pose=json.loads(p.read_text(encoding="utf8"))
            if elbow_tuck_evidence(pose)["elbowTuckedSuspected"]:
                hits.append(p.name)
        self.assertEqual(hits,["subject_002_push_up_bad_diagonal.mp4.json"])

    def test_lower_body_motion_positive_and_static_control(self):
        target=synthetic_hip_only()
        detected=lower_body_only_evidence(target)
        self.assertTrue(detected["lowerBodyOnlySuspected"],detected)
        static=deepcopy(target)
        for row in static["samples"]:
            for index in (11,12):
                row["keypoints"][index][1]=.32 if index==11 else .34
        self.assertFalse(lower_body_only_evidence(static)["lowerBodyOnlySuspected"])

    def test_severe_arm_asymmetry_positive_and_equal_arms_control(self):
        target=synthetic_asymmetry()
        result=arm_asymmetry_evidence(target)
        self.assertTrue(result["severeArmAsymmetrySuspected"],result)
        equal=deepcopy(target)
        for row in equal["samples"]:
            # same upper arm/wrist vector reflected to other shoulder
            l=row["keypoints"][9]
            equal_right=equal[0] if False else [1.0-l[0],l[1],.99]
            row["keypoints"][10]=equal_right
        self.assertFalse(arm_asymmetry_evidence(equal)["severeArmAsymmetrySuspected"])

    @requires_research_data
    def test_reviewed_head_alignment_case_is_detected_without_general_spam(self):
        self.assertTrue(head_alignment_evidence(load("good","021","diagonal"))["headForwardSuspected"])
        hits=[]
        for path in ROOT.glob("*/*.json"):
            pose=json.loads(path.read_text(encoding="utf8"))
            if head_alignment_evidence(pose)["headForwardSuspected"]:
                hits.append(path.name)
        self.assertEqual(hits,["subject_021_push_up_good_diagonal.mp4.json"])

    def test_head_forward_positive_and_missing_nose_control(self):
        pose=synthetic_head_forward()
        result=head_alignment_evidence(pose)
        self.assertTrue(result["headForwardSuspected"],result)
        no_head=deepcopy(pose)
        for row in no_head["samples"]:
            row["keypoints"][0][2]=0.0
        self.assertFalse(head_alignment_evidence(no_head)["headForwardSuspected"])

    def test_knee_variant_still_prevents_all_eight_standard_cues(self):
        result=assemble_feedback({"predictedLabel":"ERROR","errorProbability":.91},
            {"suspected":True},{"hipLowSuspected":True},
            {"shallowDepthSuspected":True},{"hipHighSuspected":True},
            {"extremeElbowFlareSuspected":True},{"elbowTuckedSuspected":True},
            {"lowerBodyOnlySuspected":True},{"severeArmAsymmetrySuspected":True},
            {"headForwardSuspected":True})
        self.assertEqual(result["coachingItems"],[])
        self.assertEqual(result["predictedLabel"],"UNSUPPORTED_VARIANT")

    def test_all_independent_signals_can_be_returned_together(self):
        result=assemble_feedback({"predictedLabel":"NORMAL","errorProbability":.11},
            {"suspected":False},{"hipLowSuspected":True},
            {"shallowDepthSuspected":True},{"hipHighSuspected":True},
            {"extremeElbowFlareSuspected":True},{"elbowTuckedSuspected":True},
            {"lowerBodyOnlySuspected":True},{"severeArmAsymmetrySuspected":True},
            {"headForwardSuspected":True})
        self.assertEqual([i["code"] for i in result["coachingItems"]],
                         [i["code"] for i in CUES])
        self.assertEqual(result["predictedLabel"],"REVIEW_NEEDED")
        self.assertIsNone(result["errorProbability"])


if __name__=="__main__":
    unittest.main()
