"""Verify optional reference-facing metadata and the shared profile contract."""

from contextlib import redirect_stdout
from io import StringIO
import copy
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

    def test_read_profile_rejects_invalid_shared_contracts(self):
        valid = self.generate("contract.json")
        valid_with_repetition = {**valid, "completed_repetitions": 1, "repetitions": [{}]}
        self.assertEqual(read_profile(valid_with_repetition), [{}])

        invalid_profiles = []
        missing_definitions = copy.deepcopy(valid_with_repetition)
        del missing_definitions["measurement_definitions"]
        invalid_profiles.append(("missing measurement definitions", missing_definitions))

        wrong_coordinate_system = copy.deepcopy(valid_with_repetition)
        wrong_coordinate_system["measurement_definitions"]["coordinate_system"] = "image_pixels_y_up_x_right"
        invalid_profiles.append(("unsupported coordinate system", wrong_coordinate_system))

        missing_phase_steps = copy.deepcopy(valid_with_repetition)
        del missing_phase_steps["measurement_definitions"]["normalization_steps_per_phase"]
        invalid_profiles.append(("missing normalization steps", missing_phase_steps))

        wrong_phase_steps = copy.deepcopy(valid_with_repetition)
        wrong_phase_steps["measurement_definitions"]["normalization_steps_per_phase"] = 19
        invalid_profiles.append(("unsupported normalization steps", wrong_phase_steps))

        mismatched_count = copy.deepcopy(valid_with_repetition)
        mismatched_count["completed_repetitions"] = 2
        invalid_profiles.append(("repetition count mismatch", mismatched_count))

        string_count = copy.deepcopy(valid_with_repetition)
        string_count["completed_repetitions"] = "1"
        invalid_profiles.append(("string repetition count", string_count))

        missing_side = copy.deepcopy(valid_with_repetition)
        del missing_side["selected_side"]
        invalid_profiles.append(("missing selected side", missing_side))

        invalid_side = copy.deepcopy(valid_with_repetition)
        invalid_side["selected_side"] = "front"
        invalid_profiles.append(("invalid selected side", invalid_side))

        for label, profile in invalid_profiles:
            with self.subTest(contract=label):
                with self.assertRaises((KeyError, TypeError, ValueError)):
                    read_profile(profile)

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
