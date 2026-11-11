"""합성 COCO 관절 좌표로 측면 방향 판별을 검증합니다."""

import unittest

from detect_facing import detect_facing


WIDTH = 1000


def face(nose, left_ear, right_ear):
    points = [None] * 17
    for index, point in ((0, nose), (3, left_ear), (4, right_ear)):
        if point is not None:
            x, confidence = point
            points[index] = (x, 250, confidence)
    return points


LEFT = face((470, 0.9), (490, 0.9), (494, 0.9))
RIGHT = face((530, 0.9), (506, 0.9), (510, 0.9))


class DetectFacingTests(unittest.TestCase):
    def test_left_facing(self):
        self.assertEqual(detect_facing([LEFT] * 5, frame_width=WIDTH), "left")

    def test_right_facing(self):
        self.assertEqual(detect_facing([RIGHT] * 5, frame_width=WIDTH), "right")

    def test_mirrored_coordinates_reverse_direction(self):
        mirrored = [
            (WIDTH - 1 - point[0], *point[1:]) if point is not None else None
            for point in LEFT
        ]
        mirrored[3], mirrored[4] = mirrored[4], mirrored[3]
        self.assertEqual(detect_facing([mirrored] * 5, frame_width=WIDTH), "right")

    def test_one_visible_ear_is_sufficient(self):
        for ears in ((None, (490, 0.9)), ((490, 0.9), None)):
            self.assertEqual(detect_facing([face((470, 0.9), *ears)] * 5, frame_width=WIDTH), "left")

    def test_missing_nose_or_both_ears(self):
        for frame in (face(None, (490, 0.9), (494, 0.9)), face((470, 0.9), None, None)):
            self.assertIsNone(detect_facing([frame] * 8, frame_width=WIDTH))

    def test_low_confidence_nose_or_ears(self):
        for frame in (face((470, 0.49), (490, 0.9), None), face((470, 0.9), (490, 0.49), None)):
            self.assertIsNone(detect_facing([frame] * 8, frame_width=WIDTH))

    def test_not_enough_valid_frames_or_coverage(self):
        for frames in ([], [LEFT] * 4, [LEFT] * 5 + [None] * 16):
            self.assertIsNone(detect_facing(frames, frame_width=WIDTH))

    def test_conflicting_frame_votes_are_inconclusive(self):
        self.assertIsNone(detect_facing([LEFT, RIGHT] * 5, frame_width=WIDTH))
        self.assertIsNone(detect_facing([LEFT] * 7 + [RIGHT] * 3, frame_width=WIDTH))

    def test_accepts_some_wrong_votes_at_agreement_threshold(self):
        self.assertEqual(detect_facing([LEFT] * 6 + [RIGHT] * 2, frame_width=WIDTH), "left")

    def test_ambiguous_ear_offsets_do_not_vote(self):
        for frame in (face((500, 0.9), (470, 0.9), (530, 0.9)),
                      face((500, 0.9), (498, 0.9), None),
                      face((500, 0.9), (490, 0.9), (499, 0.9))):
            self.assertIsNone(detect_facing([frame] * 8, frame_width=WIDTH))

    def test_invalid_points_are_ignored(self):
        for x in (float("nan"), float("inf"), -1, WIDTH):
            self.assertIsNone(detect_facing([face((x, 0.9), (490, 0.9), None)] * 8, frame_width=WIDTH))

    def test_invalid_frame_width_is_rejected(self):
        with self.assertRaises(ValueError):
            detect_facing([LEFT] * 5, frame_width=0)


if __name__ == "__main__":
    unittest.main()
