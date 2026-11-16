"""Deterministic temporal features for YOLO COCO-17 pose, shared by training and inference."""
import math
from statistics import mean, pstdev
from server.common.normalize import JOINTS, angle

FEATURE_SCHEMA = "pose-summary-v1"
SAMPLE_FPS = 10
STATS = ("mean", "std", "min", "max", "p10", "p90", "motion", "coverage")
FEATURE_NAMES = tuple(f"{joint}_{stat}" for joint in JOINTS for stat in STATS) + ("pose_coverage", "video_duration")

def features_from_pose(pose):
    if pose.get("schemaVersion") != 1 or not isinstance(pose.get("samples"), list):
        raise ValueError("INVALID_POSE")
    samples = pose["samples"]
    if len(samples) < 8:
        raise ValueError("INSUFFICIENT_FRAMES")
    ratio = float(pose.get("aspectRatio", 1))
    if not math.isfinite(ratio) or ratio <= 0:
        raise ValueError("INVALID_ASPECT_RATIO")
    by_joint = {name: [] for name in JOINTS}
    observed = 0
    for sample in samples:
        points = sample.get("keypoints")
        if not isinstance(points, list) or len(points) != 17:
            continue
        if sum(1 for point in points if len(point) == 3 and point[2] >= 0.3) < 6:
            continue
        observed += 1
        for name, indices in JOINTS.items():
            value = angle(points, indices, ratio)
            if value is not None:
                by_joint[name].append(float(value))
    coverage = observed / len(samples)
    if coverage < 0.7:
        raise ValueError("POSE_NOT_DETECTED")
    result = []
    for name in JOINTS:
        values = by_joint[name]
        if len(values) < max(3, int(len(samples) * 0.2)):
            result.extend([0.0] * (len(STATS) - 1) + [len(values) / len(samples)])
            continue
        ordered = sorted(values)
        n = len(values)
        changes = [abs(values[i] - values[i - 1]) for i in range(1, n)]
        result.extend([mean(values), pstdev(values), ordered[0], ordered[-1],
            ordered[int((n - 1) * 0.1)], ordered[int((n - 1) * 0.9)],
            mean(changes) if changes else 0.0, n / len(samples)])
    duration = float(pose.get("videoDurationSeconds", 0))
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError("INVALID_DURATION")
    result.extend([coverage, duration])
    if len(result) != len(FEATURE_NAMES) or any(not math.isfinite(v) for v in result):
        raise ValueError("INVALID_FEATURES")
    return result, round(coverage, 4)
