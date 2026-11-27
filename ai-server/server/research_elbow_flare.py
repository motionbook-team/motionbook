"""Exploratory strong elbow-flare signal, front-oriented 2D push-up videos.

Only flags sustained *extreme* elbow separation while elbows are visibly bent.
This is an observation under stringent geometry gates, not a universal
safe elbow angle or clinician-validated technique diagnosis.
"""
from __future__ import annotations

import numpy as np

MIN_CONF = 0.60
MIN_FRAMES = 15
MIN_SHARE = 0.60
MIN_FRONT_RATIO = 1.60
MIN_EXTREME_MEDIAN = 1.20
MIN_EXTREME_SHARE = 0.60
EXTREME_FRAME_OFFSET = 1.12
MAX_BENT_ANGLE = 125.0
MIN_BENT_SHARE = 0.65


def _angle(a, b, c):
    u = a - b
    v = c - b
    denom = float(np.linalg.norm(u) * np.linalg.norm(v))
    if denom < 1e-6:
        return float("nan")
    return float(np.degrees(np.arccos(np.clip(float(np.dot(u, v)) / denom, -1, 1))))


def elbow_flare_evidence(pose: dict) -> dict:
    samples = pose.get("samples") or []
    aspect = float(pose.get("aspectRatio") or 1.0)
    measured = []
    for sample in samples:
        raw = sample.get("keypoints")
        if not isinstance(raw, list) or len(raw) != 17:
            continue
        pts = np.asarray(raw, dtype=float)
        if pts.shape != (17, 3) or not np.isfinite(pts).all():
            continue
        ids = (5, 6, 7, 8, 9, 10, 11, 12)
        if min(pts[i, 2] for i in ids) < MIN_CONF:
            continue
        xy = pts[:, :2].copy()
        xy[:, 0] *= aspect
        shoulder_width = float(np.linalg.norm(xy[5] - xy[6]))
        elbow_width = float(np.linalg.norm(xy[7] - xy[8]))
        torso_length = float(np.mean([
            np.linalg.norm(xy[5] - xy[11]),
            np.linalg.norm(xy[6] - xy[12]),
        ]))
        if shoulder_width < 0.03 or torso_length < 0.03:
            continue
        angles = [_angle(xy[s], xy[e], xy[w])
                  for s, e, w in ((5, 7, 9), (6, 8, 10))]
        if not np.isfinite(angles).all():
            continue
        measured.append((
            elbow_width / shoulder_width - 1,
            shoulder_width / torso_length,
            float(np.mean(angles)),
        ))
    count = len(measured)
    total = len(samples)
    if count:
        arr = np.asarray(measured, dtype=float)
        median_offset = float(np.median(arr[:, 0]))
        front_ratio = float(np.median(arr[:, 1]))
        bent_share = float(np.mean(arr[:, 2] < MAX_BENT_ANGLE))
        extreme_share = float(np.mean(
            (arr[:, 0] > EXTREME_FRAME_OFFSET) &
            (arr[:, 2] < MAX_BENT_ANGLE)
        ))
    else:
        median_offset = front_ratio = None
        bent_share = extreme_share = 0.0
    visible_share = count / max(total, 1)
    suspected = bool(
        count >= MIN_FRAMES
        and visible_share >= MIN_SHARE
        and front_ratio is not None and front_ratio >= MIN_FRONT_RATIO
        and median_offset is not None and median_offset >= MIN_EXTREME_MEDIAN
        and bent_share >= MIN_BENT_SHARE
        and extreme_share >= MIN_EXTREME_SHARE
    )
    assessable = bool(
        count >= MIN_FRAMES
        and visible_share >= MIN_SHARE
        and front_ratio is not None
        and front_ratio >= MIN_FRONT_RATIO
    )
    if count >= MIN_FRAMES and front_ratio is not None and front_ratio < MIN_FRONT_RATIO:
        reason = "NOT_FRONT_ORIENTED"
    elif count < MIN_FRAMES or visible_share < MIN_SHARE:
        reason = "INSUFFICIENT_VISIBLE_JOINTS"
    else:
        reason = None
    return {
        "assessmentStatus": "ASSESSED" if assessable else "UNASSESSABLE",
        "unassessableReason": reason,
        "extremeElbowFlareSuspected": suspected,
        "visibleFrames": count,
        "totalFrames": total,
        "visibleFraction": round(visible_share, 4),
        "medianOutwardElbowOffset": round(median_offset, 4) if median_offset is not None else None,
        "frontViewWidthRatio": round(front_ratio, 4) if front_ratio is not None else None,
        "bentElbowFrameFraction": round(bent_share, 4),
        "extremeBentFrameFraction": round(extreme_share, 4),
        "isRepetitionSpecific": False,
        "verifiedAccuracy": False,
        "basis": "Very wide elbow separation in sustained bent-arm front-facing 2D observations",
    }
