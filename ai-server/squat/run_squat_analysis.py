"""Run the existing squat analysis stages for one user video."""

import argparse
import json
from pathlib import Path
import subprocess
import sys


SCRIPT_DIR = Path(__file__).resolve().parent
SUPPORTED_VIDEO_EXTENSIONS = {".mp4", ".mov", ".webm"}
FACINGS = ("left", "right")


class AnalysisError(Exception):
    def __init__(self, stage, message):
        super().__init__(f"{stage}: {message}")


def run_stage(script, arguments, *, expected):
    print(f"[{script}]", flush=True)
    command = [sys.executable, "-B", str(SCRIPT_DIR / f"{script}.py"), *map(str, arguments)]
    try:
        subprocess.run(command, check=True)
    except subprocess.CalledProcessError as error:
        raise AnalysisError(script, f"exited with code {error.returncode}; see stage output above") from error
    except OSError as error:
        raise AnalysisError(script, str(error)) from error
    for path in expected:
        if not path.is_file():
            raise AnalysisError(script, f"expected output missing: {path}")


def run_analysis(video, expert_profile, expert_facing, user_facing, output_dir, *, model=None, target_point=None):
    if not video.is_file():
        raise AnalysisError("input", f"user video not found: {video}")
    if video.suffix.lower() not in SUPPORTED_VIDEO_EXTENSIONS:
        raise AnalysisError("input", "supported video formats: MP4, MOV, WebM")
    if not expert_profile.is_file():
        raise AnalysisError("input", f"expert profile not found: {expert_profile}")

    # An existing directory is rejected even if empty, so a failed or concurrent
    # run cannot provide stale intermediate results to a later stage.
    try:
        output_dir.mkdir(parents=True, exist_ok=False)
    except OSError as error:
        raise AnalysisError("output_dir", f"could not create a new run directory: {error}") from error

    overlay = output_dir / "pose.mp4"
    pose = overlay.with_suffix(".jsonl")
    angles = output_dir / "angles.jsonl"
    repetitions = output_dir / "reps.json"
    basic = output_dir / "basic-score.json"
    user_profile = output_dir / "user-profile.json"
    comparison = output_dir / "expert-comparison.json"
    final = output_dir / "final-score.json"

    extraction_args = [video, "--output", overlay]
    if model is not None:
        extraction_args.extend(("--model", model))
    if target_point is not None:
        extraction_args.extend(("--target-point", *target_point))

    run_stage("extract_pose", extraction_args, expected=(overlay, pose))
    run_stage("analyze_angles", [pose, "--output", angles], expected=(angles,))
    run_stage("count_reps", [angles, pose, "--output", repetitions], expected=(repetitions,))
    shared_inputs = [angles, pose, repetitions]
    run_stage("score_squat", [*shared_inputs, "--align-attempts", "--output", basic], expected=(basic,))
    run_stage(
        "build_reference_profile", [*shared_inputs, "--basic-score", basic, "--output", user_profile],
        expected=(user_profile,),
    )
    run_stage(
        "compare_expert",
        [expert_profile, user_profile, "--expert-facing", expert_facing,
         "--user-facing", user_facing, "--output", comparison],
        expected=(comparison,),
    )
    run_stage("combine_scores", [basic, comparison, "--require-alignment", "--output", final], expected=(final,))
    return final


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path)
    parser.add_argument("--expert-profile", required=True, type=Path)
    parser.add_argument("--expert-facing", required=True, choices=FACINGS)
    parser.add_argument("--user-facing", required=True, choices=FACINGS)
    parser.add_argument("--output-dir", required=True, type=Path, help="New directory for this run")
    parser.add_argument("--model", type=Path, help="Optional local pose model passed to extract_pose.py")
    parser.add_argument("--target-point", type=float, nargs=2, metavar=("X", "Y"),
                        help="Optional initial user target, normalized from 0 to 1")
    args = parser.parse_args()

    try:
        final = run_analysis(args.video, args.expert_profile, args.expert_facing,
                             args.user_facing, args.output_dir, model=args.model,
                             target_point=args.target_point)
        try:
            status = json.loads(final.read_text(encoding="utf-8"))["status"]
            if status not in ("calculated", "withheld"):
                raise ValueError("unknown final score status")
        except (OSError, ValueError, KeyError, TypeError) as error:
            raise AnalysisError("final_result", str(error)) from error
    except AnalysisError as error:
        parser.exit(1, f"Analysis failed at {error}\n")

    print(f"Analysis completed ({status}) | Final result: {final}")


if __name__ == "__main__":
    main()
