"""Prepare a precision squat reference profile without modifying the generic profile."""
import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

SQUAT = Path(__file__).resolve().parent / "squat"
MODEL = Path(__file__).resolve().parent.parent / "yolo26n-pose.pt"


def stage(name, *args):
    command = [sys.executable, str(SQUAT / f"{name}.py"), *map(str, args)]
    result = subprocess.run(command, capture_output=True, text=True, timeout=360)
    if result.returncode:
        raise RuntimeError(f"{name} failed: {result.stderr[-1500:] or result.stdout[-1500:]}")


def prepare(video: Path, output: Path):
    if not video.is_file() or output.exists():
        raise ValueError("Source video missing or output profile already exists")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="precision-squat-", dir=output.parent) as folder:
        root = Path(folder)
        overlay = root / "pose.mp4"
        pose = root / "pose.jsonl"
        facing = root / "facing.json"
        angles = root / "angles.jsonl"
        reps = root / "reps.json"
        basic = root / "basic.json"
        profile = root / "profile.json"
        extract_args = [video, "--output", overlay, "--facing-output", facing]
        if MODEL.is_file():
            extract_args += ["--model", MODEL]
        stage("extract_pose", *extract_args)
        stage("analyze_angles", pose, "--output", angles)
        stage("count_reps", angles, pose, "--output", reps)
        counts = json.loads(reps.read_text(encoding="utf-8-sig"))
        if counts.get("total_repetitions", 0) < 1:
            raise ValueError("No complete squat repetitions detected")
        stage("score_squat", angles, pose, reps, "--align-attempts", "--output", basic)
        stage("build_reference_profile", angles, pose, reps,
              "--basic-score", basic, "--facing-input", facing, "--output", profile)
        data = json.loads(profile.read_text(encoding="utf-8-sig"))
        if not data.get("repetitions"):
            raise ValueError("Squat precision profile contains no repetitions")
        # Atomic publish: readers never observe a partial JSON file.
        temporary = root / "publish.json"
        temporary.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        os.replace(temporary, output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--video", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    prepare(args.video.resolve(), args.output.resolve())
