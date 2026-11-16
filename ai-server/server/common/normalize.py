"""Camera-aware joint angles derived from COCO-17 landmarks."""
import math

# elbow, shoulder, hip, knee on both sides.
JOINTS = {
    "left_elbow": (5, 7, 9),
    "right_elbow": (6, 8, 10),
    "left_shoulder": (7, 5, 11),
    "right_shoulder": (8, 6, 12),
    "left_hip": (5, 11, 13),
    "right_hip": (6, 12, 14),
    "left_knee": (11, 13, 15),
    "right_knee": (12, 14, 16),
}
MIN_CONFIDENCE = 0.35


def angle(points, joints, ratio):
    try:
        a, b, c = [points[i] for i in joints]
        if min(a[2], b[2], c[2]) < MIN_CONFIDENCE:
            return None
        u = ((a[0] - b[0]) * ratio, a[1] - b[1])
        v = ((c[0] - b[0]) * ratio, c[1] - b[1])
        size = math.hypot(*u) * math.hypot(*v)
        if size < 1e-7:
            return None
        return round(math.degrees(math.acos(max(-1, min(1, (u[0]*v[0]+u[1]*v[1])/size)))), 2)
    except (IndexError, TypeError, ValueError, ZeroDivisionError):
        return None


def from_pose(pose):
    if pose.get("schemaVersion") != 1 or not isinstance(pose.get("samples"), list):
        raise ValueError("INVALID_POSE")
    ratio = float(pose.get("aspectRatio", 1.0))
    if not math.isfinite(ratio) or ratio <= 0:
        raise ValueError("INVALID_ASPECT_RATIO")
    frames = []
    for frame in pose["samples"]:
        points = frame.get("keypoints")
        if not isinstance(points, list) or len(points) < 17:
            continue
        values = {name: value for name, joints in JOINTS.items()
                  if (value := angle(points, joints, ratio)) is not None}
        if len(values) >= 3:
            frames.append({"time": float(frame["time"]), "angles": values})
    if len(frames) < 8 or len(frames) < 0.6 * len(pose["samples"]):
        raise ValueError("POSE_NOT_DETECTED")
    return frames


def view_signature(pose):
    # Shoulder width relative to projected torso size hints at a major camera-view mismatch.
    widths = []
    for frame in pose.get("samples", []):
        p = frame.get("keypoints")
        if not isinstance(p, list) or len(p) < 17:
            continue
        if min(p[i][2] for i in (5, 6, 11, 12)) < MIN_CONFIDENCE:
            continue
        shoulder = (p[5][0] + p[6][0]) / 2, (p[5][1] + p[6][1]) / 2
        hip = (p[11][0] + p[12][0]) / 2, (p[11][1] + p[12][1]) / 2
        torso = math.hypot(shoulder[0] - hip[0], shoulder[1] - hip[1])
        if torso > 1e-5:
            widths.append(abs(p[5][0] - p[6][0]) / torso)
    if len(widths) < 5:
        return None
    return round(sorted(widths)[len(widths)//2], 3)
