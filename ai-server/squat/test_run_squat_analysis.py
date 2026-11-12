"""Verify the squat runner's wiring and failure boundaries."""

from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from run_squat_analysis import AnalysisError, main, run_analysis
from test_compare_expert import profile


REAL_RUN = subprocess.run


class RunnerTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.video = self.root / "user video.mp4"
        self.video.touch()
        self.reference = self.root / "reference.json"
        self.reference.write_text("{}", encoding="utf-8")
        self.output = self.root / "new run"
        self.detected_facing = "right"
        self.use_real_comparison = False

    def run_job(self, **options):
        return run_analysis(self.video, self.reference, "right", "left", self.output, **options)

    def simulate_stage(self, command, *, check):
        script = Path(command[2]).stem
        args = command[3:]
        output = Path(args[args.index("--output") + 1])
        source = str(self.output / "reps.json")
        identities = [{"id": f"{i * 3}:{i * 3 + 1}:{i * 3 + 2}", "kind": "completed"} for i in range(5)]
        if script == "extract_pose":
            output.touch()
            output.with_suffix(".jsonl").touch()
            facing_path = Path(args[args.index("--facing-output") + 1])
            facing_path.write_text(json.dumps({"facing": self.detected_facing}), encoding="utf-8")
        elif script == "score_squat":
            output.write_text(json.dumps({
                "exercise": "squat", "average_score": 80, "completed_repetitions": 5,
                "graded_repetitions": 5, "graded_attempts": 5,
                "attempt_alignment": {
                    "source": source, "attempts": [{**row, "score": 80} for row in identities],
                    "incomplete_attempt_count": 0, "unassessable_attempt_count": 0,
                },
            }), encoding="utf-8")
        elif script == "build_reference_profile" and self.use_real_comparison:
            user = profile(torso=-30)
            user["repetitions"] *= len(identities)
            user["completed_repetitions"] = len(identities)
            user["attempt_alignment"] = {
                "source": source,
                "attempts": [{**row, "completed_repetition": index}
                             for index, row in enumerate(identities, 1)],
            }
            output.write_text(json.dumps(user), encoding="utf-8")
        elif script == "compare_expert":
            if self.use_real_comparison:
                return REAL_RUN(command, check=check, capture_output=True)
            rows = [
                {"user_repetition": i, "status": "comparable" if i <= self.success else "not_comparable",
                 "similarity_score": 90 if i <= self.success else None}
                for i in range(1, 6)
            ]
            output.write_text(json.dumps({
                "exercise": "squat", "status": "comparable", "average_similarity_score": 90,
                "user_completed_repetitions": 5, "comparable_user_repetitions": self.success,
                "repetitions": rows,
                "attempt_alignment": {
                    "source": source,
                    "attempts": [{**identity, **row} for identity, row in zip(identities, rows, strict=True)],
                },
            }), encoding="utf-8")
        elif script == "combine_scores":
            return REAL_RUN(command, check=check, capture_output=True)
        else:
            output.touch()
        return subprocess.CompletedProcess(command, 0)

    def test_one_extraction_and_shared_intermediates_with_exact_80_percent(self):
        self.success = 4
        self.reference.write_text('{"facing":"left"}', encoding="utf-8")
        with patch("run_squat_analysis.subprocess.run", side_effect=self.simulate_stage) as run:
            result = self.run_job(target_point=(0.5, 0.6))
        commands = {Path(call.args[0][2]).stem: call.args[0][3:] for call in run.call_args_list}
        self.assertEqual(run.call_count, 7)
        self.assertEqual(list(commands), [
            "extract_pose", "analyze_angles", "count_reps", "score_squat",
            "build_reference_profile", "compare_expert", "combine_scores",
        ])
        self.assertEqual(commands["extract_pose"][0], str(self.video))
        self.assertIn("--facing-output", commands["extract_pose"])
        self.assertEqual(commands["extract_pose"][-3:], ["--target-point", "0.5", "0.6"])
        self.assertEqual(commands["score_squat"][:3], commands["build_reference_profile"][:3])
        self.assertIn("--align-attempts", commands["score_squat"])
        self.assertIn("--require-alignment", commands["combine_scores"])
        profile_args = commands["build_reference_profile"]
        self.assertEqual(profile_args[profile_args.index("--basic-score") + 1],
                         str(self.output / "basic-score.json"))
        self.assertEqual(commands["score_squat"][:3], [
            str(self.output / name) for name in ("angles.jsonl", "pose.jsonl", "reps.json")
        ])
        self.assertEqual(commands["compare_expert"][:6], [
            str(self.reference), str(self.output / "user-profile.json"),
            "--expert-facing", "right", "--user-facing", "left",
        ])
        score = json.loads(result.read_text(encoding="utf-8"))
        self.assertEqual(score["attempt_comparison_success_ratio"], 0.8)
        self.assertEqual(score["final_score"], 85)

    def run_with_real_comparison(self, expert, user_facing, *, cli=False, **options):
        self.use_real_comparison = True
        self.detected_facing = user_facing
        self.reference.write_text(json.dumps(expert), encoding="utf-8")
        with patch("run_squat_analysis.subprocess.run", side_effect=self.simulate_stage):
            if cli:
                args = ["run_squat_analysis.py", str(self.video), "--expert-profile", str(self.reference),
                        "--output-dir", str(self.output)]
                with patch.object(sys, "argv", args), redirect_stdout(StringIO()):
                    main()
                path = self.output / "final-score.json"
            else:
                path = run_analysis(self.video, self.reference, output_dir=self.output, **options)
        return (
            json.loads(path.read_bytes()),
            json.loads((self.output / "expert-comparison.json").read_bytes()),
        )

    def test_cli_auto_directions_compensate_for_opposite_facing(self):
        result, comparison = self.run_with_real_comparison({**profile(), "facing": "right"}, "left", cli=True)
        self.assertEqual(comparison["orientation"], {
            "expert_facing": "right", "user_facing": "left", "user_torso_sign_multiplier": -1,
        })
        self.assertEqual(result["final_score"], 90)

    def test_legacy_profile_uses_explicit_expert_and_automatic_user(self):
        result, comparison = self.run_with_real_comparison(profile(), "left", expert_facing="right")
        self.assertEqual(comparison["orientation"]["user_facing"], "left")
        self.assertEqual(result["final_score"], 90)

    def assert_direction_withheld(self, result, comparison):
        self.assertEqual(comparison["reason"], "facing_direction_unconfirmed")
        self.assertEqual(result["status"], "withheld")
        self.assertIsNone(result["final_score"])
        basic = json.loads((self.output / "basic-score.json").read_bytes())
        self.assertEqual(basic["average_score"], 80)
        self.assertEqual(result["basic_score"], 80)

    def test_unknown_user_direction_preserves_basic_score_and_withholds_final(self):
        self.assert_direction_withheld(*self.run_with_real_comparison({**profile(), "facing": "right"}, None))

    def test_legacy_profile_without_override_withholds_final(self):
        self.assert_direction_withheld(*self.run_with_real_comparison(profile(), "left"))

    def test_withheld_is_completed_not_execution_failure(self):
        self.success = 3
        args = [
            "run_squat_analysis.py", str(self.video), "--expert-profile", str(self.reference),
            "--expert-facing", "right", "--user-facing", "left", "--output-dir", str(self.output),
        ]
        stdout = StringIO()
        with (
            patch.object(sys, "argv", args),
            patch("run_squat_analysis.subprocess.run", side_effect=self.simulate_stage),
            redirect_stdout(stdout),
        ):
            main()
        score = json.loads((self.output / "final-score.json").read_text(encoding="utf-8"))
        self.assertIn("Analysis completed (withheld)", stdout.getvalue())
        self.assertIsNone(score["final_score"])
        self.assertIn("expert_attempt_success_ratio_below_minimum", score["reasons"])

    def test_invalid_video_path_and_format(self):
        with patch("run_squat_analysis.subprocess.run") as run:
            self.video = self.root / "missing.mp4"
            with self.assertRaisesRegex(AnalysisError, "input: user video not found"):
                self.run_job()
            self.video = self.root / "invalid.txt"
            self.video.touch()
            with self.assertRaisesRegex(AnalysisError, "input: supported video formats"):
                self.run_job()
            run.assert_not_called()
            self.assertFalse(self.output.exists())

    def test_missing_expert_profile_stops_before_inference(self):
        self.reference.unlink()
        with patch("run_squat_analysis.subprocess.run") as run:
            with self.assertRaisesRegex(AnalysisError, "input: expert profile not found"):
                self.run_job()
            run.assert_not_called()
            self.assertFalse(self.output.exists())

    def test_existing_run_is_never_reused(self):
        self.output.mkdir()
        stale = self.output / "final-score.json"
        stale.write_text("old result", encoding="utf-8")
        with patch("run_squat_analysis.subprocess.run") as run:
            with self.assertRaisesRegex(AnalysisError, "output_dir:"):
                self.run_job()
            run.assert_not_called()
        self.assertEqual(stale.read_text(encoding="utf-8"), "old result")

    def test_stage_failure_stops_later_stages(self):
        def fail_angles(command, *, check):
            if Path(command[2]).stem == "analyze_angles":
                raise subprocess.CalledProcessError(1, command)
            return self.simulate_stage(command, check=check)

        with patch("run_squat_analysis.subprocess.run", side_effect=fail_angles) as run:
            with self.assertRaisesRegex(AnalysisError, "analyze_angles: exited with code 1"):
                self.run_job()
            self.assertEqual(run.call_count, 2)
        self.assertFalse((self.output / "final-score.json").exists())

    def test_missing_stage_output_stops_later_stages(self):
        with patch("run_squat_analysis.subprocess.run") as run:
            with self.assertRaisesRegex(AnalysisError, "extract_pose: expected output missing"):
                self.run_job()
            run.assert_called_once()

    def test_extractor_error_includes_failed_stage(self):
        with patch("run_squat_analysis.subprocess.run", side_effect=subprocess.CalledProcessError(1, [])) as run:
            with self.assertRaisesRegex(AnalysisError, "extract_pose: exited with code 1"):
                self.run_job(model=self.root / "missing-model.pt")
            run.assert_called_once()
            self.assertEqual(run.call_args.args[0][-2:], ["--model", str(self.root / "missing-model.pt")])


if __name__ == "__main__":
    unittest.main()
