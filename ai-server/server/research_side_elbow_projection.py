"""Research-only side-camera elbow projection metrics (NOT an elbow flare diagnosis).

A single side camera does not observe shoulder abduction along the depth axis.
These features are measurements for future validation, never fault labels.
"""
from __future__ import annotations
import numpy as np

MIN_CONF = 0.55
MAX_BENT_ANGLE = 145.0
MIN_BENT_FRAMES = 15

def _angle(u, v):
    den = float(np.linalg.norm(u) * np.linalg.norm(v))
    if den <= 1e-6:
        return float("nan")
    return float(np.degrees(np.arccos(np.clip(np.dot(u, v) / den, -1.0, 1.0))))

def side_elbow_projection_evidence(pose: dict) -> dict:
    samples = pose.get("samples") or []
    aspect = float(pose.get("aspectRatio") or 1.0)
    observations = {}
    for side, indices in (("left", (5,7,9,11)), ("right", (6,8,10,12))):
        measurements = []
        for sample in samples:
            raw = sample.get("keypoints")
            if not isinstance(raw, list) or len(raw) != 17:
                continue
            pts = np.asarray(raw, dtype=float)
            if pts.shape != (17,3) or not np.isfinite(pts).all():
                continue
            if min(pts[i,2] for i in indices) < MIN_CONF:
                continue
            xy = pts[:,:2].copy()
            xy[:,0] *= aspect
            s,e,w,h = xy[list(indices)]
            torso = h-s
            upper = e-s
            torso_length = float(np.linalg.norm(torso))
            upper_length = float(np.linalg.norm(upper))
            if min(torso_length, upper_length) < .025:
                continue
            elbow_angle = _angle(s-e,w-e)
            if not np.isfinite(elbow_angle) or elbow_angle >= MAX_BENT_ANGLE:
                continue
            along = float(np.dot(upper,torso) / torso_length / upper_length)
            transverse = float(abs(np.linalg.det(np.stack([torso,upper])))
                               / torso_length / upper_length)
            measurements.append((elbow_angle, along, transverse))
        observations[side] = measurements
    selected = max(observations, key=lambda key: len(observations[key]))
    measured = np.asarray(observations[selected], dtype=float)
    available = len(measured) >= MIN_BENT_FRAMES
    return {
        "status": "MEASURED_NOT_VALIDATED" if available else "INSUFFICIENT_BENT_ARM_FRAMES",
        "selectedSide": selected if len(measured) else None,
        "bentFrames": int(len(measured)),
        "totalFrames": len(samples),
        "medianElbowAngle": round(float(np.median(measured[:,0])), 3) if len(measured) else None,
        "medianLongitudinalProjection": round(float(np.median(measured[:,1])), 4) if len(measured) else None,
        "medianTransverseProjection": round(float(np.median(measured[:,2])), 4) if len(measured) else None,
        "elbowFlareSuspected": None,
        "verifiedAccuracy": False,
        "isRepetitionSpecific": False,
        "basis": "2D side-view projection only; cannot independently identify 3D shoulder abduction",
    }
