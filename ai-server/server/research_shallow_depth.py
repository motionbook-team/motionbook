"""Conservative experimental shallow-pushup motion check.

Uses the identical tracked elbow angles and cycle measurements as the trained
video-level feature extractor. The result is a *suspicion*, not repetition
ground truth or a claim that all push-ups must reach one fixed angle.
"""
import numpy as np

from server.research_pushup_features import FEATURE_NAMES, GEOM, enhanced_features, frame_geometry

MIN_VALID_FRAMES = 15
MIN_VISIBLE_SHARE = 0.70
MIN_ELBOW_P10 = 135.0
MIN_SWING = 8.0
MAX_SWING = 40.0
MAX_CYCLE_RATE = 0.10
MAX_BELOW_100 = 0.03


def shallow_depth_evidence(pose: dict) -> dict:
    samples = pose.get("samples") or []
    aspect = float(pose.get("aspectRatio") or 1)
    angles = np.asarray(
        [frame_geometry(sample, aspect)[GEOM.index("elbow")] for sample in samples],
        dtype=float,
    )
    valid = angles[np.isfinite(angles)]
    total = len(samples)
    observed = len(valid)
    visible_share = observed / max(total, 1)
    if observed >= 8:
        p10, p90 = (float(x) for x in np.percentile(valid, [10, 90]))
        swing = p90 - p10
        vector = enhanced_features(pose)
        cycle_rate = float(vector[FEATURE_NAMES.index("relative_cycle_count")])
        below100 = float(vector[FEATURE_NAMES.index("arm_below_100_fraction")])
    else:
        p10 = p90 = swing = cycle_rate = below100 = float("nan")

    detected = bool(
        observed >= MIN_VALID_FRAMES
        and visible_share >= MIN_VISIBLE_SHARE
        and np.isfinite([p10, swing, cycle_rate, below100]).all()
        and p10 >= MIN_ELBOW_P10
        and MIN_SWING <= swing <= MAX_SWING
        and cycle_rate <= MAX_CYCLE_RATE
        and below100 <= MAX_BELOW_100
    )
    def metric(value):
        return round(float(value), 4) if np.isfinite(value) else None

    return {
        "shallowDepthSuspected": detected,
        "observedFrames": observed,
        "totalFrames": total,
        "visibleShare": metric(visible_share),
        "elbowP10Degrees": metric(p10),
        "elbowMotionSpreadDegrees": metric(swing),
        "cycleSignalPerSecond": metric(cycle_rate),
        "below100Fraction": metric(below100),
        "isRepetitionSpecific": False,
        "verifiedAccuracy": False,
        "basis": "limited sustained elbow flexion with small repeated motion signal",
    }
