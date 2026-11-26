"""Experimental conservative high-hip ("pike") 2D side-oriented cue.

Measured from COCO-17 shoulder/hip/ankle geometry; not a 3D
clinical posture judgement or repetition-level error classification.
View / joint-confidence gates are intentionally restrictive to avoid
the common diagonal-view projection artifact.
"""
from __future__ import annotations

import numpy as np

MIN_CONF = 0.60
MIN_VALID_FRAMES = 15
MIN_VALID_SHARE = 0.60
MIN_AXIS_HORIZONTAL = 0.70
MIN_BODY_AXIS_SQUARED = 0.04
MAX_MEDIAN_OFFSET = -0.12
MIN_ABOVE_LINE_SHARE = 0.60
HIGH_OFFSET_THRESHOLD = -0.10
MAX_SHOULDER_WIDTH_RATIO = 0.20
MAX_HIP_WIDTH_RATIO = 0.075


def hip_high_evidence(pose: dict) -> dict:
    samples = pose.get("samples") or []
    aspect = float(pose.get("aspectRatio") or 1)
    measured = []
    for sample in samples:
        raw = sample.get("keypoints")
        if not isinstance(raw, list) or len(raw) != 17:
            continue
        points = np.asarray(raw, dtype=float)
        if points.shape != (17, 3) or not np.isfinite(points).all():
            continue
        # Side/diagonal view evidence needs both shoulders, both hips,
        # and both ankles simultaneously visible.
        required = (5, 6, 11, 12, 15, 16)
        if min(points[i, 2] for i in required) < MIN_CONF:
            continue
        xy = points[:, :2].copy()
        xy[:, 0] *= aspect
        shoulder_width = np.linalg.norm(xy[5] - xy[6])
        hip_width = np.linalg.norm(xy[11] - xy[12])
        sides = []
        for shoulder, hip, ankle in ((5, 11, 15), (6, 12, 16)):
            origin = xy[shoulder]
            axis = xy[ankle] - origin
            length_sq = float(np.dot(axis, axis))
            if length_sq < MIN_BODY_AXIS_SQUARED:
                continue
            length = np.sqrt(length_sq)
            if abs(axis[0]) / length < MIN_AXIS_HORIZONTAL:
                continue
            relative = xy[hip] - origin
            signed = float(np.sign(axis[0]) * (
                axis[0] * relative[1] - axis[1] * relative[0]
            ) / length_sq)
            sides.append((signed, shoulder_width / length, hip_width / length))
        if sides:
            measured.append(np.median(np.asarray(sides), axis=0))

    count = len(measured)
    total = len(samples)
    if count:
        rows = np.asarray(measured)
        signed_offset = float(np.median(rows[:, 0]))
        shoulder_ratio = float(np.median(rows[:, 1]))
        hip_ratio = float(np.median(rows[:, 2]))
        above_share = float(np.mean(rows[:, 0] < HIGH_OFFSET_THRESHOLD))
    else:
        signed_offset = shoulder_ratio = hip_ratio = None
        above_share = 0.0
    visible_share = count / max(total, 1)
    suspected = bool(
        count >= MIN_VALID_FRAMES
        and visible_share >= MIN_VALID_SHARE
        and signed_offset is not None
        and signed_offset <= MAX_MEDIAN_OFFSET
        and above_share >= MIN_ABOVE_LINE_SHARE
        and shoulder_ratio < MAX_SHOULDER_WIDTH_RATIO
        and hip_ratio < MAX_HIP_WIDTH_RATIO
    )
    return {
        "hipHighSuspected": suspected,
        "visibleFrames": count,
        "totalFrames": total,
        "visibleFraction": round(visible_share, 4),
        "medianSignedOffset": round(signed_offset, 4) if signed_offset is not None else None,
        "aboveLineFrameFraction": round(above_share, 4),
        "shoulderWidthRatio": round(shoulder_ratio, 4) if shoulder_ratio is not None else None,
        "hipWidthRatio": round(hip_ratio, 4) if hip_ratio is not None else None,
        "isClinicallyValidated": False,
        "isRepetitionSpecific": False,
        "basis": "Sustained high hip relative to shoulder-ankle axis in side-like 2D geometry",
    }
