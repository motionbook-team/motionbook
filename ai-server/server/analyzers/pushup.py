"""Initial push-up evaluator using the project's existing YOLO pose extraction."""
import json
import math
import os
from pathlib import Path
from statistics import median



class PushupError(Exception):
    def __init__(self, code: str, message: str):
        self.code = code
        super().__init__(message)


SIDES = {"left": (5, 7, 9, 11, 15), "right": (6, 8, 10, 12, 16)}
UP, DOWN, CONFIDENCE = 150, 125, 0.4


def joint_angle(a, b, c):
    u, v = (a[0] - b[0], a[1] - b[1]), (c[0] - b[0], c[1] - b[1])
    length = math.hypot(*u) * math.hypot(*v)
    if length < 1e-8:
        return None
    dot = (u[0] * v[0] + u[1] * v[1]) / length
    return math.degrees(math.acos(max(-1.0, min(1.0, dot))))


def observed_frames(pose, aspect_ratio=1.0):
    samples = pose.get("samples")
    if pose.get("schemaVersion") != 1 or not isinstance(samples, list):
        raise PushupError("INVALID_INPUT", "관절 추출 결과가 올바르지 않습니다.")
    if len(samples) < 12 or pose.get("coverage", 0) < 0.65:
        raise PushupError("POSE_NOT_DETECTED", "사람의 움직임이 충분히 확인되지 않습니다.")
    sides = {}
    for name, indices in SIDES.items():
        rows = []
        for sample in samples:
            points = sample.get("keypoints")
            if not isinstance(points, list) or len(points) < 17 or any(
                not isinstance(points[i], list) or len(points[i]) < 3
                or points[i][2] < CONFIDENCE for i in indices
            ):
                rows.append(None)
                continue
            # xyn coordinates are separately normalized by width and height.
            # Restore pixel aspect ratio before measuring joint angles.
            shoulder, elbow, wrist, hip, ankle = [(points[i][0] * aspect_ratio, points[i][1])
                                                  for i in indices]
            arm = joint_angle(shoulder, elbow, wrist)
            body = joint_angle(shoulder, hip, ankle)
            rows.append((float(sample["time"]), arm, body) if arm is not None and body is not None else None)
        valid = sum(r is not None for r in rows)
        jumps = sum(a is not None and b is not None and abs(a[1] - b[1]) > 90
                    for a, b in zip(rows, rows[1:]))
        sides[name] = (valid - 4 * jumps, valid, rows)
    _, valid, selected = max(sides.values(), key=lambda row: (row[0], row[1]))
    if valid < max(12, len(samples) * 0.60):
        raise PushupError("POSE_NOT_DETECTED", "옆모습의 관절이 충분히 보이지 않습니다.")
    return selected


def smooth(rows):
    output = []
    for i, row in enumerate(rows):
        if row is None:
            output.append(None)
            continue
        nearby = [rows[j] for j in range(max(0, i - 1), min(len(rows), i + 2))
                  if rows[j] is not None]
        output.append((row[0], median(v[1] for v in nearby), median(v[2] for v in nearby)))
    return output


def repetition_metrics(rows):
    rows = smooth(rows)
    state, start = "UP", 0
    result = []
    for i, row in enumerate(rows):
        if row is None:
            continue
        elbow = row[1]
        if state == "UP" and elbow >= UP:
            start, state = i, "DOWN"
        elif state == "DOWN" and elbow <= DOWN:
            state = "FINISH"
        elif state == "FINISH" and elbow >= UP:
            span = [r for r in rows[start:i + 1] if r is not None]
            low, high = min(v[1] for v in span), max(v[1] for v in span)
            if high - low >= 35 and len(span) >= 4:
                result.append({
                    "depth": low, "extension": high, "range": high - low,
                    "alignment": median(v[2] for v in span),
                })
            start, state = i, "DOWN"
    return result


def summarize(pose, role, video_path):
    import cv2
    capture = cv2.VideoCapture(str(video_path))
    width = capture.get(cv2.CAP_PROP_FRAME_WIDTH)
    height = capture.get(cv2.CAP_PROP_FRAME_HEIGHT)
    capture.release()
    if width <= 0 or height <= 0:
        raise PushupError("INVALID_INPUT", "영상 크기를 확인할 수 없습니다.")
    metrics = repetition_metrics(observed_frames(pose, aspect_ratio=width / height))
    if not metrics:
        raise PushupError("NOT_COMPARABLE", f"{role} 영상에서 완전한 푸쉬업 반복을 확인할 수 없습니다.")
    return {
        "count": len(metrics),
        **{key: median(row[key] for row in metrics)
           for key in ("depth", "extension", "range", "alignment")},
    }


def clamp(value):
    return max(0.0, min(1.0, value))


def evaluate(user, reference):
    # Similarity to the selected expert, not a medically validated form-quality grade.
    depth = clamp(1 - abs(user["depth"] - reference["depth"]) / 45)
    extension = clamp(1 - abs(user["extension"] - reference["extension"]) / 35)
    alignment = clamp(1 - abs(user["alignment"] - reference["alignment"]) / 50)
    motion = clamp(1 - abs(user["range"] - reference["range"]) / 65)
    score = round(100 * (0.30 * depth + 0.20 * extension
                         + 0.25 * alignment + 0.25 * motion), 1)
    feedback = []
    if user["depth"] > reference["depth"] + 10:
        feedback.append("기준 영상보다 팔꿈치가 덜 굽혀집니다. 조금 더 내려가세요.")
    elif user["depth"] < reference["depth"] - 10:
        feedback.append("기준 영상보다 팔꿈치를 더 깊게 굽히고 있습니다.")
    if user["extension"] < reference["extension"] - 10:
        feedback.append("기준 영상보다 팔꿈치가 덜 펴집니다.")
    if abs(user["alignment"] - reference["alignment"]) > 15:
        feedback.append("기준 영상과 몸통 정렬 각도에 차이가 있습니다.")
    if abs(user["range"] - reference["range"]) > 12:
        feedback.append("기준 영상과 팔꿈치 가동 범위에 차이가 있습니다.")
    if not feedback:
        feedback.append("측정된 푸쉬업 반복에서 기준 영상과 움직임이 유사합니다.")
    return score, feedback


def run(request):
    from analyze_pose import analyze as extract_pose
    default_model = Path(__file__).resolve().parents[3] / "yolo26n-pose.pt"
    os.environ.setdefault("MOTIONBOOK_POSE_MODEL", str(default_model))
    reference_json = request.referencePosePath
    if reference_json is None:
        reference_json = request.workDir / "reference-pose.json"
        extract_pose(request.referenceVideoPath, reference_json)
    user_json = request.workDir / "user-pose.json"
    extract_pose(request.userVideoPath, user_json)
    try:
        user = summarize(json.loads(user_json.read_text(encoding="utf-8")), "사용자", request.userVideoPath)
        reference = summarize(json.loads(reference_json.read_text(encoding="utf-8")), "기준", request.referenceVideoPath)
    except (OSError, json.JSONDecodeError) as exc:
        raise PushupError("ANALYSIS_ERROR", "분석용 관절 데이터를 읽지 못했습니다.") from exc
    score, feedback = evaluate(user, reference)
    (request.workDir / "pushup-summary.json").write_text(
        json.dumps({"user": user, "reference": reference, "score": score,
                    "feedback": feedback}, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"score": score, "feedback": feedback}
