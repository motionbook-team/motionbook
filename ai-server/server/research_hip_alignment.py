"""Exploratory, conservative 2D side-view hip alignment signal.

This does not prove that a repetition has a form error. It only supports
a short cue when a *sustained* hip-below-shoulder/ankle-axis deviation is
visible, with calibrated 2D COCO17 confidence and orientation checks.
"""
from __future__ import annotations

import numpy as np

MIN_CONFIDENCE = 0.60
MIN_VISIBLE_FRAMES = 15
MIN_VISIBLE_SHARE = 0.60
MIN_HORIZONTAL_AXIS = 0.65
MIN_BODY_AXIS_SQUARED = 0.04
MIN_MEDIAN_SAG = 0.095
MIN_FRACTION_ABOVE_08 = 0.75


def hip_alignment_evidence(pose: dict) -> dict:
    samples = pose.get("samples") or []
    aspect = float(pose.get("aspectRatio") or 1.0)
    per_frame = []
    for sample in samples:
        raw = sample.get("keypoints")
        if not isinstance(raw, list) or len(raw) != 17:
            continue
        points = np.asarray(raw, dtype=float)
        if points.shape != (17, 3):
            continue
        xy = points[:, :2].copy()
        xy[:, 0] *= aspect
        sides = []
        for shoulder, hip, ankle in ((5, 11, 15), (6, 12, 16)):
            ids = [shoulder, hip, ankle]
            if not np.isfinite(points[ids]).all():
                continue
            if min(points[i, 2] for i in ids) < MIN_CONFIDENCE:
                continue
            start = xy[shoulder]
            axis = xy[ankle] - start
            length_squared = float(np.dot(axis, axis))
            if length_squared < MIN_BODY_AXIS_SQUARED:
                continue
            if abs(axis[0]) / np.sqrt(length_squared) < MIN_HORIZONTAL_AXIS:
                continue
            relative = xy[hip] - start
            # Orient to the image x-axis so a low hip is positive
            # whether the person faces left or right.
            sag = float(np.sign(axis[0]) *
                        (axis[0] * relative[1] - axis[1] * relative[0]) /
                        length_squared)
            sides.append(sag)
        if sides:
            per_frame.append(float(np.median(sides)))

    count = len(per_frame)
    total = len(samples)
    median = float(np.median(per_frame)) if count else None
    fraction = float(np.mean(np.asarray(per_frame) > 0.08)) if count else 0.0
    seen_share = count / max(total, 1)
    suspected = bool(
        count >= MIN_VISIBLE_FRAMES
        and seen_share >= MIN_VISIBLE_SHARE
        and median is not None and median >= MIN_MEDIAN_SAG
        and fraction >= MIN_FRACTION_ABOVE_08
    )
    return {
        "hipLowSuspected": suspected,
        "visibleFrames": count,
        "totalFrames": total,
        "visibleFraction": round(seen_share, 4),
        "medianSignedOffset": round(median, 4) if median is not None else None,
        "belowLineFrameFraction": round(fraction, 4),
        "isClinicallyValidated": False,
        "isRepetitionSpecific": False,
        "basis": "Sustained 2D hip-below-shoulder-to-ankle reference line",
    }
