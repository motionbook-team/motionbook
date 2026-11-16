"""Backfill versioned comparison profiles for reference videos already READY."""
import argparse
from pathlib import Path
from server.common.profile import save_profile


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--pose-dir", required=True)
    parser.add_argument("--profile-dir", required=True)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    output = Path(args.profile_dir).resolve()
    output.mkdir(parents=True, exist_ok=True)
    succeeded, failed = 0, 0
    for pose in sorted(Path(args.pose_dir).resolve().glob("*.json")):
        if pose.name.endswith(".processing.json"):
            continue
        profile = output / pose.name
        if profile.exists() and not args.force:
            continue
        try:
            candidate = output / (pose.stem + ".backfill.tmp")
            save_profile(pose, candidate)
            candidate.replace(profile)
            succeeded += 1
        except (ValueError, OSError, KeyError, TypeError) as exc:
            failed += 1
            print(f"Skipped {pose.name}: {exc}")
            candidate.unlink(missing_ok=True)
    print(f"profiles_created={succeeded}, profiles_failed={failed}")


if __name__ == "__main__":
    main()
