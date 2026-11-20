"""Check facing diagnostics with one mocked pose inference per video frame."""

from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import extract_pose


def tensor(rows):
    data = Mock()
    data.cpu.return_value.tolist.return_value = rows
    return data


class ExtractFacingTests(unittest.TestCase):
    def run_extraction(self, nose_x, confidence=0.9, *, target=0, width=1000, ear_y=50, save_facing=False):
        directory = Path(self.enterContext(TemporaryDirectory()))
        video, model_path, output = [directory / name for name in ("input.mp4", "model.pt", "pose.mp4")]
        video.touch()
        model_path.touch()

        points = [[100, 50, 0.9] for _ in range(17)]
        points[0] = [nose_x, 50, confidence]
        points[3] = [500, ear_y, 0.9]
        points[4] = [502, ear_y, 0.9]
        keypoints = SimpleNamespace(data=[tensor(points)])
        result = SimpleNamespace(
            boxes=SimpleNamespace(xyxy=tensor([[50, 0, 900, 90]])),
            keypoints=[keypoints.data[0]],
        )

        class SingleTarget(list):
            @property
            def data(self):
                return self

            def __getitem__(self, index):
                value = super().__getitem__(index)
                return SingleTarget(value) if isinstance(index, slice) else value

        result.keypoints = SingleTarget(result.keypoints)
        frame = SimpleNamespace(shape=(100, width, 3))
        capture = Mock()
        capture.get.return_value = 30
        capture.read.side_effect = [(True, frame)] * 5 + [(False, None)]
        model = Mock(task="pose", model=SimpleNamespace(yaml={"kpt_shape": [17, 3]}))
        model.predict.return_value = [result]
        tracker = Mock()
        tracker.continuity = None
        tracker.select.return_value = (target, "tracked" if target is not None else "missing_target")

        def writer(path, *_args):
            Path(path).touch()
            return Mock()

        stdout = StringIO()
        with (
            patch.object(extract_pose, "YOLO", return_value=model) as yolo,
            patch.object(extract_pose, "TargetTracker", return_value=tracker),
            patch.object(extract_pose, "draw_pose"),
            patch.multiple(extract_pose.cv2, VideoCapture=Mock(return_value=capture),
                           VideoWriter=writer, rectangle=Mock(), putText=Mock()),
            patch.object(extract_pose, "detect_facing", wraps=extract_pose.detect_facing) as detector,
            redirect_stdout(stdout),
        ):
            if save_facing:
                returned = extract_pose.analyze(
                    video, model_path, output, 0.5, facing_output=directory / "facing.json"
                )
            else:
                returned = extract_pose.analyze(video, model_path, output, 0.5)

        self.assertIsNone(returned)
        yolo.assert_called_once_with(str(model_path))
        self.assertEqual(model.predict.call_count, 5)
        self.assertEqual(keypoints.data[0].cpu.call_count, 5 if target is not None else 0)
        detector.assert_called_once()
        self.assertEqual(detector.call_args.kwargs, {"frame_width": width})
        self.assertEqual(len(detector.call_args.args[0]), 5)
        self.assertTrue(output.is_file())
        rows = [json.loads(line) for line in output.with_suffix(".jsonl").read_text().splitlines()]
        printed = stdout.getvalue().splitlines()[-1]
        self.assertTrue(printed.startswith("Facing: "))
        direction = json.loads(printed.removeprefix("Facing: "))
        facing_path = directory / "facing.json"
        if save_facing:
            self.assertEqual(json.loads(facing_path.read_bytes()), {"facing": direction})
        else:
            self.assertFalse(facing_path.exists())
        return direction, rows

    def test_left_and_unchanged_pose_jsonl(self):
        direction, rows = self.run_extraction(470)
        self.assertEqual(direction, "left")
        expected_joints = {
            name: {"x": 100, "y": 50, "confidence": 0.9, "visible": True}
            for name, _, _ in extract_pose.JOINTS
        }
        self.assertEqual(rows, [
            {"frame": frame, "time_seconds": round(frame / 30, 6), "status": "complete",
             "joints": expected_joints, "tracking_status": "tracked", "person_count": 1,
             "target_box": [50, 0, 900, 90]}
            for frame in range(5)
        ])

    def test_optional_facing_file_preserves_direction_and_null(self):
        for nose, confidence, expected in ((470, 0.9, "left"), (530, 0.9, "right"), (530, 0.1, None)):
            with self.subTest(expected=expected):
                direction, _ = self.run_extraction(nose, confidence, save_facing=True)
                self.assertEqual(direction, expected)

    def test_existing_facing_output_is_rejected_before_inference(self):
        directory = Path(self.enterContext(TemporaryDirectory()))
        video, model, output, facing = [
            directory / name for name in ("input.mp4", "model.pt", "pose.mp4", "facing.json")
        ]
        video.touch()
        model.touch()
        facing.write_text("original", encoding="utf-8")
        with patch.object(extract_pose, "YOLO") as yolo:
            with self.assertRaisesRegex(ValueError, "new facing output"):
                extract_pose.analyze(video, model, output, 0.5, facing_output=facing)
            yolo.assert_not_called()
        self.assertEqual(facing.read_text(encoding="utf-8"), "original")
        self.assertFalse(output.exists())

    def test_right(self):
        direction, _ = self.run_extraction(530)
        self.assertEqual(direction, "right")

    def test_width_affects_minimum_horizontal_distance(self):
        direction, _ = self.run_extraction(510, width=2000)
        self.assertIsNone(direction)

    def test_missing_tracked_face(self):
        direction, rows = self.run_extraction(530, target=None)
        self.assertIsNone(direction)
        self.assertTrue(all(row["status"] == "no_person" and not row["joints"] for row in rows))

    def test_ears_outside_frame_are_unavailable(self):
        direction, rows = self.run_extraction(530, ear_y=110)
        self.assertIsNone(direction)
        self.assertTrue(all(row["status"] == "complete" for row in rows))

    def test_low_confidence_face_preserves_body_status(self):
        direction, rows = self.run_extraction(530, confidence=0.1)
        self.assertIsNone(direction)
        self.assertTrue(all(row["status"] == "complete" for row in rows))


if __name__ == "__main__":
    unittest.main()
