"""측면 영상의 COCO Pose 좌표로 화면상 방향을 추정합니다."""

import math


# COCO 17 관절의 0부터 시작하는 인덱스입니다.
NOSE = 0
EARS = (3, 4)
# 기존 스쿼트 관절 처리와 같은 최소 신뢰도입니다.
MIN_CONFIDENCE = 0.5
# 작은 좌표 흔들림을 제외하도록 영상 폭의 0.6% 이상 떨어져야 합니다.
MIN_HORIZONTAL_FRACTION = 0.006
# 소수 프레임에 의존하지 않도록 최소 5개와 전체 프레임의 25%를 요구합니다.
MIN_VALID_FRAMES = 5
MIN_VALID_FRACTION = 0.25
# 유효 프레임 중 최소 75%가 같은 방향을 가리켜야 합니다.
MIN_AGREEMENT = 0.75


def _reliable_x(point, frame_width):
    if point is None or len(point) != 3:
        return None
    x, y, confidence = point
    if not all(type(value) in (int, float) and math.isfinite(value) for value in point):
        return None
    if not (0 <= x < frame_width and y >= 0 and MIN_CONFIDENCE <= confidence <= 1):
        return None
    return x


def _frame_direction(keypoints, frame_width):
    if keypoints is None or len(keypoints) <= EARS[-1]:
        return None
    nose_x = _reliable_x(keypoints[NOSE], frame_width)
    if nose_x is None:
        return None

    offsets = []
    for index in EARS:
        ear_x = _reliable_x(keypoints[index], frame_width)
        if ear_x is not None:
            offsets.append((nose_x - ear_x) / frame_width)
    if not offsets:
        return None

    # 귀 하나만 보여도 사용할 수 있습니다. 두 귀가 보이면 두 단서가 일치해야 합니다.
    if all(offset >= MIN_HORIZONTAL_FRACTION for offset in offsets):
        return "right"
    if all(offset <= -MIN_HORIZONTAL_FRACTION for offset in offsets):
        return "left"
    return None


def detect_facing(frames, *, frame_width):
    """한 대상의 프레임별 COCO 좌표 목록을 받아 left, right 또는 None을 반환합니다.

    프레임은 COCO 순서의 픽셀 (x, y, confidence) 목록입니다.
    누락된 프레임이나 관절은 None으로 전달하며 프레임 누락도 전체 수에 포함됩니다.
    """
    if type(frame_width) not in (int, float) or not math.isfinite(frame_width) or frame_width <= 0:
        raise ValueError("frame_width는 양의 유한한 숫자여야 합니다.")

    votes = {"left": 0, "right": 0}
    total = 0
    for frame in frames:
        total += 1
        direction = _frame_direction(frame, frame_width)
        if direction is not None:
            votes[direction] += 1

    valid = sum(votes.values())
    if valid < MIN_VALID_FRAMES or valid / total < MIN_VALID_FRACTION:
        return None
    for direction, count in votes.items():
        if count / valid >= MIN_AGREEMENT:
            return direction
    return None
