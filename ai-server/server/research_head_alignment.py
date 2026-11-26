"""Experimental forward head alignment signal, visible side/diagonal footage.

Measures sustained nose projection relative to a visible shoulder-hip axis.
Does NOT assert that head motion leads a push-up repetition or prescribe a
single universal head angle. Intended for obvious alignment deviations only.
"""
import numpy as np

MIN_CONF = .55
MIN_FRAMES = 15
MIN_SHARE = .6
MIN_BODY_LEN = .30
MIN_AXIS_HORIZONTAL = .70
MAX_HEAD_ALONG = -.52
MIN_HEAD_OUTWARD = .28


def head_alignment_evidence(pose: dict) -> dict:
    samples = pose.get("samples") or []
    aspect = float(pose.get("aspectRatio") or 1.)
    values = []
    for sample in samples:
        pts = np.asarray(sample.get("keypoints"), float)
        if pts.shape != (17, 3) or not np.isfinite(pts).all():
            continue
        xy = pts[:, :2].copy()
        xy[:, 0] *= aspect
        sides = []
        for shoulder, hip, ankle in ((5, 11, 15), (6, 12, 16)):
            ids = [0, shoulder, hip, ankle]
            if min(pts[ids, 2]) < MIN_CONF:
                continue
            torso = xy[hip] - xy[shoulder]
            body = xy[ankle] - xy[shoulder]
            torso_len = np.linalg.norm(torso)
            body_len = np.linalg.norm(body)
            if (torso_len < .05 or body_len < MIN_BODY_LEN
                    or abs(body[0]) / body_len < MIN_AXIS_HORIZONTAL):
                continue
            head = xy[0] - xy[shoulder]
            along = float(np.dot(torso, head) / (torso_len ** 2))
            outward = abs(float(torso[0]*head[1] - torso[1]*head[0])) / torso_len**2
            sides.append([along, outward])
        if sides:
            values.append(np.median(sides, axis=0))
    n = len(values)
    total = len(samples)
    med = np.median(values, axis=0) if n else [None, None]
    seen = n/max(total, 1)
    suspected = bool(
        n >= MIN_FRAMES and seen >= MIN_SHARE
        and med[0] <= MAX_HEAD_ALONG
        and med[1] >= MIN_HEAD_OUTWARD
    )
    return {
        "headForwardSuspected": suspected,
        "visibleFrames": n,
        "totalFrames": total,
        "visibleFraction": round(seen,4),
        "medianHeadProjectionAlongTorso": round(float(med[0]),4) if n else None,
        "medianHeadDeviationFromTorso": round(float(med[1]),4) if n else None,
        "verifiedAccuracy": False,
        "isRepetitionSpecific": False,
        "basis": "Sustained forward nose projection relative to shoulder-hip axis in side-like 2D view",
    }
