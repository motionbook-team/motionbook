import unittest

import numpy as np

from analyze_pose_tracked import (
    FallbackIdentityTracker,
    choose_initial_target,
    status_for_target,
)


class InitialTargetSelectionTests(unittest.TestCase):
    def test_single_person_is_selected_automatically(self):
        selected, mode = choose_initial_target([{"trackId": 7}])
        self.assertEqual(selected, 7)
        self.assertEqual(mode, "single_person_auto")

    def test_multiple_people_require_manual_selection(self):
        selected, mode = choose_initial_target([{"trackId": 7}, {"trackId": 9}])
        self.assertIsNone(selected)
        self.assertEqual(mode, "manual_selection_required")

    def test_explicit_index_selects_sorted_candidate(self):
        selected, mode = choose_initial_target(
            [{"trackId": 7}, {"trackId": 9}], initial_person_index=1
        )
        self.assertEqual(selected, 9)
        self.assertEqual(mode, "explicit_initial_person_index")

    def test_explicit_track_id_takes_precedence(self):
        selected, mode = choose_initial_target(
            [{"trackId": 7}, {"trackId": 9}],
            initial_person_index=0,
            target_track_id=9,
        )
        self.assertEqual(selected, 9)
        self.assertEqual(mode, "explicit_track_id")

    def test_invalid_person_index_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "INITIAL_PERSON_INDEX_OUT_OF_RANGE"):
            choose_initial_target([{"trackId": 7}], initial_person_index=2)


class TargetStatusTests(unittest.TestCase):
    def test_missing_target_becomes_occluded_then_lost(self):
        status, missing = status_for_target(7, False, 0, 2)
        self.assertEqual((status, missing), ("OCCLUDED", 1))
        status, missing = status_for_target(7, False, missing, 2)
        self.assertEqual((status, missing), ("OCCLUDED", 2))
        status, missing = status_for_target(7, False, missing, 2)
        self.assertEqual((status, missing), ("LOST", 3))

    def test_same_id_reappearing_is_reacquired(self):
        status, missing = status_for_target(7, False, 0, 2)
        self.assertEqual(status, "OCCLUDED")
        status, missing = status_for_target(7, True, missing, 2)
        self.assertEqual((status, missing), ("REACQUIRED", 0))

    def test_no_target_with_visible_people_is_ambiguous(self):
        status, missing = status_for_target(None, True, 0, 2)
        self.assertEqual((status, missing), ("AMBIGUOUS", 0))


class FallbackIdentityTrackerTests(unittest.TestCase):
    @staticmethod
    def _candidate(box):
        x1, y1, x2, y2 = box
        return {
            "bbox": [x1, y1, x2, y2],
            "area": (x2 - x1) * (y2 - y1),
            "trackId": None,
        }

    def test_two_distinct_people_keep_ids_after_small_motion(self):
        frame1 = np.zeros((100, 200, 3), dtype=np.uint8)
        frame1[10:65, 10:65] = (0, 0, 255)
        frame1[10:65, 125:180] = (255, 0, 0)
        tracker = FallbackIdentityTracker()
        first = [self._candidate((10, 10, 65, 65)), self._candidate((125, 10, 180, 65))]
        tracker.assign(frame1, first)
        ids = [x["trackId"] for x in first]
        self.assertEqual(ids, [1, 2])

        frame2 = np.zeros((100, 200, 3), dtype=np.uint8)
        frame2[11:66, 12:67] = (0, 0, 255)
        frame2[11:66, 123:178] = (255, 0, 0)
        second = [self._candidate((12, 11, 67, 66)), self._candidate((123, 11, 178, 66))]
        tracker.assign(frame2, second)
        self.assertEqual([x["trackId"] for x in second], ids)

    def test_new_person_gets_new_id_not_the_selected_person_id(self):
        frame = np.zeros((100, 220, 3), dtype=np.uint8)
        frame[10:70, 10:70] = (0, 0, 255)
        tracker = FallbackIdentityTracker()
        first = [self._candidate((10, 10, 70, 70))]
        tracker.assign(frame, first)
        selected_id = first[0]["trackId"]

        next_frame = np.zeros((100, 220, 3), dtype=np.uint8)
        next_frame[11:71, 12:72] = (0, 0, 255)
        next_frame[10:70, 145:205] = (255, 0, 0)
        second = [self._candidate((12, 11, 72, 71)), self._candidate((145, 10, 205, 70))]
        tracker.assign(next_frame, second)
        self.assertEqual(second[0]["trackId"], selected_id)
        self.assertNotEqual(second[1]["trackId"], selected_id)

    def test_indistinguishable_overlapping_people_are_marked_ambiguous(self):
        frame = np.zeros((100, 100, 3), dtype=np.uint8)
        frame[10:80, 10:80] = (0, 0, 255)
        tracker = FallbackIdentityTracker()
        first = [self._candidate((10, 10, 80, 80)), self._candidate((10, 10, 80, 80))]
        tracker.assign(frame, first)
        next_frame = frame.copy()
        second = [self._candidate((10, 10, 80, 80)), self._candidate((10, 10, 80, 80))]
        tracker.assign(next_frame, second)
        self.assertTrue(all(x["trackId"] is None for x in second))
        self.assertTrue(all(x["associationStatus"] == "AMBIGUOUS" for x in second))


if __name__ == "__main__":
    unittest.main()
