"""Model path invariants: all YOLO pipelines share the one project-root checkpoint."""
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import analyze_pose
from prepare_precision_squat import MODEL

# This legacy script is also invoked directly and imports sibling modules by name.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "squat"))
from squat.extract_pose import DEFAULT_MODEL


ROOT = Path(__file__).resolve().parents[2]
EXPECTED = ROOT / "yolo26n-pose.pt"


class ModelPathTests(unittest.TestCase):
    def test_squat_workflows_use_root_checkpoint(self):
        self.assertEqual(MODEL, EXPECTED)
        self.assertEqual(DEFAULT_MODEL, EXPECTED)

    def test_shared_extractor_defaults_to_root_checkpoint(self):
        with patch.dict(os.environ, {"MOTIONBOOK_POSE_MODEL": ""}):
            with patch.object(analyze_pose, "YOLO") as yolo:
                with patch.object(analyze_pose.cv2, "VideoCapture") as video:
                    video.return_value.isOpened.return_value = False
                    with self.assertRaises(ValueError):
                        analyze_pose.analyze(Path("missing.mp4"), Path("missing.json"))
                    yolo.assert_called_once_with(str(EXPECTED))


if __name__ == "__main__":
    unittest.main()
