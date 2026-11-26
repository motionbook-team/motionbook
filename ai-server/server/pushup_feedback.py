"""Independent, conservative video-level cues for eight push-up fault categories.

Experimental signals are not independently validated error labels.
Knee-supported movements remain outside standard-push-up assessment.
"""
HIP_CODE = "HIP_LOW_SUSPECTED"
HIP_HIGH_CODE = "HIP_HIGH_SUSPECTED"
SHALLOW_CODE = "SHALLOW_DEPTH_SUSPECTED"
FLARE_CODE = "ELBOW_FLARE_SUSPECTED"
TUCK_CODE = "ELBOW_TUCKED_SUSPECTED"
LOWER_CODE = "LOWER_BODY_ONLY_SUSPECTED"
ASYM_CODE = "ARM_ASYMMETRY_SUSPECTED"
HEAD_CODE = "HEAD_ALIGNMENT_SUSPECTED"

# Deterministic display priority; each signal is checked independently.
CUES = (
    {
        "code": HIP_CODE, "bodyPart": "hip", "title": "엉덩이 위치",
        "message": "엉덩이를 조금 들어주세요.",
        "reason": "어깨와 발목을 잇는 기준선보다 엉덩이가 낮게 유지되는 움직임이 관측됐습니다.",
    },
    {
        "code": HIP_HIGH_CODE, "bodyPart": "hip", "title": "엉덩이 위치",
        "message": "엉덩이를 조금 낮춰주세요.",
        "reason": "어깨와 발목을 잇는 기준선보다 엉덩이가 지속적으로 높게 관측됐습니다.",
    },
    {
        "code": SHALLOW_CODE, "bodyPart": "depth", "title": "내려가는 깊이",
        "message": "상체를 조금 더 내려주세요.",
        "reason": "팔꿈치를 충분히 굽히지 않아 상체가 조금만 내려가는 움직임이 관측됐습니다.",
    },
    {
        "code": FLARE_CODE, "bodyPart": "elbow", "title": "팔꿈치 벌어짐",
        "message": "팔꿈치를 몸통 쪽으로 조금 모아주세요.",
        "reason": "정면에서 팔을 굽힐 때 양쪽 팔꿈치가 어깨 너비보다 지나치게 멀어지는 움직임이 지속적으로 관측됐습니다.",
    },
    {
        "code": TUCK_CODE, "bodyPart": "elbow", "title": "팔꿈치 밀착",
        "message": "팔꿈치를 몸통에서 조금 떨어뜨리고 손 위치를 조정해 주세요.",
        "reason": "측면 관측에서 손이 몸통 뒤쪽으로 내려가고 팔꿈치가 몸 가까이에 있는 자세가 지속됐습니다.",
    },
    {
        "code": LOWER_CODE, "bodyPart": "body", "title": "상·하체 협응",
        "message": "상체와 골반을 함께 움직여 주세요.",
        "reason": "손과 발이 고정된 상태에서 어깨는 거의 움직이지 않고 골반만 크게 움직인 것으로 관측됐습니다.",
    },
    {
        "code": ASYM_CODE, "bodyPart": "arms", "title": "좌우 팔 움직임",
        "message": "두 팔을 비슷한 깊이로 굽혀 주세요.",
        "reason": "정면에서 양쪽 팔꿈치의 굽힘 정도에 큰 차이가 지속적으로 관측됐습니다.",
    },
    {
        "code": HEAD_CODE, "bodyPart": "head", "title": "머리·목 정렬",
        "message": "고개를 몸통과 나란히 유지해 주세요.",
        "reason": "측면 관측에서 머리가 어깨·몸통의 정렬선보다 크게 앞으로 빠진 모습이 지속됐습니다.",
    },
)

CHECKS = (
    ("hipAlignment", "hipLowSuspected"),
    ("hipHigh", "hipHighSuspected"),
    ("shallowDepth", "shallowDepthSuspected"),
    ("elbowFlare", "extremeElbowFlareSuspected"),
    ("elbowTuck", "elbowTuckedSuspected"),
    ("lowerBodyOnly", "lowerBodyOnlySuspected"),
    ("armAsymmetry", "severeArmAsymmetrySuspected"),
    ("headAlignment", "headForwardSuspected"),
)


def assemble_feedback(
    model_result, knee, hip, depth, hip_high=None, elbow_flare=None,
    elbow_tuck=None, lower_body=None, arm_asym=None, head_alignment=None,
):
    """Return all measured cues without overwriting unrelated detections.

    The first cue is preserved as legacy coaching for older clients.
    """
    checks = {
        "hipAlignment": hip,
        "hipHigh": hip_high or {"hipHighSuspected": False},
        "shallowDepth": depth,
        "elbowFlare": elbow_flare or {"extremeElbowFlareSuspected": False},
        "elbowTuck": elbow_tuck or {"elbowTuckedSuspected": False},
        "lowerBodyOnly": lower_body or {"lowerBodyOnlySuspected": False},
        "armAsymmetry": arm_asym or {"severeArmAsymmetrySuspected": False},
        "headAlignment": head_alignment or {"headForwardSuspected": False},
    }
    result = dict(model_result)
    result["postureChecks"] = checks
    result["movementEvidence"] = knee
    # A missing flare signal is not proof that the elbows are properly aligned.
    flare_check = checks["elbowFlare"]
    result["assessmentLimitations"] = (
        [{"code": "ELBOW_FLARE_UNASSESSABLE",
          "reason": flare_check.get("unassessableReason") or "NOT_FRONT_ORIENTED"}]
        if flare_check.get("assessmentStatus") == "UNASSESSABLE" else []
    )
    result["assessmentIncomplete"] = bool(result["assessmentLimitations"])
    result["coachingItems"] = []
    result["coaching"] = None

    if knee.get("suspected", False):
        result.update({
            "predictedLabel": "UNSUPPORTED_VARIANT",
            "classificationApplicable": False,
            "movementType": "KNEE_PUSHUP_SUSPECTED",
            "errorProbability": None,
        })
        return result

    result.update({
        "classificationApplicable": True,
        "movementType": "STANDARD_PUSHUP_CANDIDATE",
    })
    triggered = [
        dict(cue, verifiedAccuracy=False, scope="video")
        for cue, (group, flag) in zip(CUES, CHECKS)
        if checks[group].get(flag) is True
    ]
    result["coachingItems"] = triggered
    result["coaching"] = triggered[0] if triggered else None
    if triggered and result.get("predictedLabel") == "NORMAL":
        result.update({
            "predictedLabel": "REVIEW_NEEDED",
            "classificationApplicable": False,
            "errorProbability": None,
        })
    return result
