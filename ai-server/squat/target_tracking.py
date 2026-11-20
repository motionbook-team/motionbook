"""Conservative single-target association for a squat clip."""

from dataclasses import dataclass
from math import hypot, sqrt

import cv2


MAX_LOST_SECONDS = 0.75
OVERLAP_LIMIT = 0.25
MATCH_MARGIN = 0.10


@dataclass(frozen=True)
class Box:
    x1: float
    y1: float
    x2: float
    y2: float

    @property
    def center(self):
        return ((self.x1 + self.x2) / 2, (self.y1 + self.y2) / 2)

    @property
    def height(self):
        return self.y2 - self.y1

    @property
    def area(self):
        return (self.x2 - self.x1) * self.height

    def contains(self, x, y):
        return self.x1 <= x <= self.x2 and self.y1 <= y <= self.y2

    def iou(self, other):
        intersection = (
            max(0, min(self.x2, other.x2) - max(self.x1, other.x1))
            * max(0, min(self.y2, other.y2) - max(self.y1, other.y1))
        )
        return intersection / (self.area + other.area - intersection)


def torso_histogram(frame, box):
    height, width = frame.shape[:2]
    box_width = box.x2 - box.x1
    x1 = max(0, int(box.x1 + 0.25 * box_width))
    x2 = min(width, int(box.x2 - 0.25 * box_width))
    y1 = max(0, int(box.y1 + 0.22 * box.height))
    y2 = min(height, int(box.y1 + 0.52 * box.height))
    if x1 >= x2 or y1 >= y2:
        return None
    hsv = cv2.cvtColor(frame[y1:y2, x1:x2], cv2.COLOR_BGR2HSV)
    histogram = cv2.calcHist([hsv], [0, 1], None, [18, 8], [0, 180, 0, 256])
    return cv2.normalize(histogram, None, alpha=1, norm_type=cv2.NORM_L1)


class TargetTracker:
    def __init__(self, point=None):
        self.point = point
        self.box = None
        self.last_time = None
        self.appearance = None
        self.lost = False
        self.continuity = None

    def select(self, frame, boxes, time):
        self.continuity = None
        anchor_time = self.last_time
        height, width = frame.shape[:2]
        candidates = [(index, box) for index, box in enumerate(boxes) if box.area > 0 and box.height > 0]
        if self.box is None:
            return self._initialize(frame, candidates, width, height, time)
        if self.lost or time - self.last_time > MAX_LOST_SECONDS:
            self.lost = True
            return None, "target_lost"

        matches = []
        for index, box in candidates:
            overlap = self.box.iou(box)
            distance = hypot(*(a - b for a, b in zip(self.box.center, box.center))) / self.box.height
            ratio = box.area / self.box.area
            if not 0.45 <= ratio <= 2.2 or (overlap < 0.20 and distance > 0.28):
                continue
            appearance = torso_histogram(frame, box)
            if self.appearance is None or appearance is None:
                continue
            difference = cv2.compareHist(self.appearance, appearance, cv2.HISTCMP_BHATTACHARYYA)
            if difference > 0.65:
                continue
            similarity = 0.55 * overlap + 0.30 * (1 - difference) + 0.15 * max(0, 1 - distance)
            matches.append((similarity, index, box, appearance))

        if not matches:
            return None, "target_missing"
        matches.sort(key=lambda match: match[0], reverse=True)
        similarity, index, box, appearance = matches[0]
        if len(matches) > 1 and similarity - matches[1][0] < MATCH_MARGIN:
            return None, "ambiguous_match"
        self.continuity = {
            "version": 1,
            "anchor_time": anchor_time,
            "matched": True,
        }
        if self._overlaps(index, box, candidates):
            return None, "overlap"
        self._accept(box, appearance, time)
        return index, "tracked"

    def _initialize(self, frame, candidates, width, height, time):
        if not candidates:
            return None, "waiting_for_target"
        if self.point is not None:
            x, y = self.point[0] * width, self.point[1] * height
            candidates_at_point = [(index, box) for index, box in candidates if box.contains(x, y)]
            if len(candidates_at_point) != 1:
                return None, "target_point_not_unique"
            index, box = candidates_at_point[0]
        else:
            def prominence(candidate):
                _, box = candidate
                x, y = box.center
                distance = hypot(x / width - 0.5, y / height - 0.5)
                return sqrt(box.area / (width * height)) * (1 - distance)

            ranked = sorted(candidates, key=prominence, reverse=True)
            index, box = ranked[0]
            if len(ranked) > 1 and prominence(ranked[1]) >= 0.90 * prominence(ranked[0]):
                return None, "ambiguous_initial_target"

        if self._overlaps(index, box, candidates):
            return None, "overlap"
        appearance = torso_histogram(frame, box)
        if appearance is None:
            return None, "target_crop_unavailable"
        self._accept(box, appearance, time)
        return index, "selected"

    def _accept(self, box, appearance, time):
        self.box = box
        self.last_time = time
        if self.appearance is None:
            self.appearance = appearance
        else:
            self.appearance = 0.90 * self.appearance + 0.10 * appearance

    @staticmethod
    def _overlaps(index, box, candidates):
        return any(other != index and box.iou(candidate) >= OVERLAP_LIMIT
                   for other, candidate in candidates)
