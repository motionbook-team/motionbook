"""Conservative 2D *suspected* knee-supported variation gate.

Not a true physical floor contact detector; only keypoint geometry.
"""
import numpy as np
from server.research_pushup_features import angle2

MIN_CONF = .60
KNEE_ANGLE_MAX = 125.0
ANKLE_ABOVE_KNEE_MIN_Y = .12
MIN_POSITIVE_SHARE = .70
MIN_VISIBLE_FRAMES = 8

def knee_support_evidence(pose):
    positive = []
    knee_angles = []
    aspect = float(pose.get("aspectRatio") or 1.0)
    for sample in pose.get("samples", []):
        k = sample.get("keypoints")
        if not isinstance(k, list) or len(k) != 17:
            continue
        p = np.asarray(k, dtype=float)
        sides = []
        for h, knee, ankle in ((11, 13, 15), (12, 14, 16)):
            if not np.isfinite(p[[h, knee, ankle], :]).all():
                continue
            if min(p[h, 2], p[knee, 2], p[ankle, 2]) < MIN_CONF:
                continue
            xy = p[:, :2].copy()
            xy[:, 0] *= aspect  # normalized x/y must be in the same physical units
            angle = angle2(xy[h], xy[knee], xy[ankle])
            if not np.isfinite(angle):
                continue
            sides.append((angle, p[knee, 1]-p[ankle, 1]))
        if not sides:
            continue
        # One clearly seen leg is sufficient for side-view footage;
        # unseen knees must not count as positive.
        best = max(sides, key=lambda item: item[1])
        knee_angles.append(float(best[0]))
        positive.append(any(
            angle < KNEE_ANGLE_MAX and rise > ANKLE_ABOVE_KNEE_MIN_Y
            for angle, rise in sides
        ))
    seen = len(positive)
    fraction = float(np.mean(positive)) if positive else 0.0
    suspected = seen >= MIN_VISIBLE_FRAMES and fraction >= MIN_POSITIVE_SHARE
    return {
        "suspected": bool(suspected),
        "kneeVisibleFrames": seen,
        "supportPostureFraction": round(fraction, 4),
        "kneeAngleMedianDegrees": round(float(np.median(knee_angles)), 1) if knee_angles else None,
        "basis": "2D flexed knees and elevated ankles sustained across visible frames",
        "isFloorContactProven": False,
    }
