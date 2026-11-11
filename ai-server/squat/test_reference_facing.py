"""Verify optional reference-facing metadata and legacy profile compatibility."""

from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from build_reference_profile import main
from compare_expert import read_profile


class ReferenceFacingTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.angles = self.root / "angles.jsonl"
        self.pose = self.root / "pose.jsonl"
        self.reps = self.root / "reps.json"
        self.facing = self.root / "facing.json"
        frame = {"frame": 0, "time_seconds": 0}
        self.angles.write_text(json.dumps({**frame, "pose_status": "no_person"}), encoding="utf-8")
        self.pose.write_text(json.dumps({**frame, "status": "no_person", "joints": {}}), encoding="utf-8")
        self.reps.write_text(json.dumps({
            "selected_side": "left", "total_repetitions": 0, "repetitions": [],
            "initial_bent_motion_excluded": False, "incomplete_motions": [],
        }), encoding="utf-8")

    def generate(self, name, *options):
        output = self.root / name
        args = ["build_reference_profile.py", str(self.angles), str(self.pose), str(self.reps),
                "--output", str(output), *options]
        with patch.object(sys, "argv", args), redirect_stdout(StringIO()):
            main()
        return json.loads(output.read_bytes())

    def test_legacy_and_new_profiles_are_readable(self):
        legacy = self.generate("legacy.json")
        self.assertNotIn("facing", legacy)
        self.assertEqual(read_profile(legacy), [])
        for index, facing in enumerate(("left", "right", None)):
            with self.subTest(facing=facing):
                self.facing.write_text(json.dumps({"facing": facing}), encoding="utf-8")
                result = self.generate(f"profile-{index}.json", "--facing-input", str(self.facing))
                self.assertEqual(result, {**legacy, "facing": facing})
                self.assertEqual(result["selected_side"], "left")
                self.assertEqual(read_profile(result), [])

    def test_invalid_facing_is_not_silently_assigned(self):
        for payload in ({}, {"facing": "front"}, {"facing": 0}, []):
            with self.subTest(payload=payload):
                self.facing.write_text(json.dumps(payload), encoding="utf-8")
                with patch("sys.stderr", new_callable=StringIO) as stderr:
                    with self.assertRaises(SystemExit) as error:
                        self.generate("invalid.json", "--facing-input", str(self.facing))
                self.assertEqual(error.exception.code, 1)
                self.assertIn("Facing JSON", stderr.getvalue())
                self.assertFalse((self.root / "invalid.json").exists())


if __name__ == "__main__":
    unittest.main()
