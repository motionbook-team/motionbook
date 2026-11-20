"""Tests for target selection and identity continuity in squat extraction."""

import unittest

import numpy as np

from target_tracking import Box, TargetTracker


TARGET = Box(80, 30, 155, 195)
BACKGROUND = Box(15, 55, 48, 135)
OVERLAPPING = Box(110, 30, 180, 195)


def scene(boxes):
    frame = np.zeros((240, 240, 3), dtype=np.uint8)
    for box, color in boxes:
        frame[int(box.y1):int(box.y2), int(box.x1):int(box.x2)] = color
    return frame


class TrackingTests(unittest.TestCase):
    def setUp(self):
        self.tracker = TargetTracker()
        self.frame = scene([(BACKGROUND, (255, 0, 0)), (TARGET, (0, 180, 255))])

    def test_keeps_target_when_detection_order_changes(self):
        self.assertEqual(self.tracker.select(self.frame, [BACKGROUND, TARGET], 0), (1, "selected"))
        self.assertEqual(self.tracker.select(self.frame, [TARGET, BACKGROUND], .1), (0, "tracked"))

    def test_point_override_can_choose_smaller_subject(self):
        tracker = TargetTracker((.12, .4))
        self.assertEqual(tracker.select(self.frame, [TARGET, BACKGROUND], 0), (1, "selected"))

    def test_rejects_overlap_and_resumes_original_target(self):
        self.tracker.select(self.frame, [TARGET, BACKGROUND], 0)
        overlapping = scene([(OVERLAPPING, (255, 0, 0)), (TARGET, (0, 180, 255))])
        self.assertEqual(self.tracker.select(overlapping, [TARGET, OVERLAPPING], .1), (None, "overlap"))
        self.assertEqual(self.tracker.continuity,
                         {"version": 1, "anchor_time": 0, "matched": True})
        self.assertEqual(self.tracker.select(self.frame, [BACKGROUND, TARGET], .2), (1, "tracked"))
        self.assertEqual(self.tracker.continuity,
                         {"version": 1, "anchor_time": 0, "matched": True})

    def test_refuses_to_switch_to_other_person_at_same_location(self):
        self.tracker.select(self.frame, [TARGET, BACKGROUND], 0)
        replacement = scene([(TARGET, (255, 0, 0))])
        self.assertEqual(self.tracker.select(replacement, [TARGET], .1), (None, "target_missing"))
        self.assertIsNone(self.tracker.continuity)
        self.assertEqual(self.tracker.select(self.frame, [TARGET, BACKGROUND], .9), (None, "target_lost"))

    def test_no_automatic_reselection_after_long_absence(self):
        self.tracker.select(self.frame, [TARGET, BACKGROUND], 0)
        self.assertEqual(self.tracker.select(self.frame, [BACKGROUND], .1), (None, "target_missing"))
        self.assertEqual(self.tracker.select(self.frame, [TARGET, BACKGROUND], 1), (None, "target_lost"))
        self.assertEqual(self.tracker.select(self.frame, [TARGET], 1.1), (None, "target_lost"))


if __name__ == "__main__":
    unittest.main()
