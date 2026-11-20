"""Offline diagnostics only. Never changes repetition counts or scores."""
import argparse
from dataclasses import asdict
import json
from pathlib import Path
from count_reps import Settings, aligned_samples, load_jsonl


def longest_hold(rows, threshold, max_gap):
    start = previous = None
    longest = 0.0
    for time, angle in rows:
        if angle is None or angle < threshold:
            start = previous = None
            continue
        if previous is None or time - previous > max_gap:
            start = time
        previous = time
        longest = max(longest, time - start)
    return round(longest, 6)


def bottom_candidates(rows, settings):
    candidates, run = [], []
    for time, angle in rows + [(None, None)]:
        if (angle is None or angle > settings.bottom_deg
                or (run and time - run[-1][0] > settings.max_gap_seconds)):
            if run and run[-1][0] - run[0][0] + 1e-9 >= settings.hold_seconds:
                bottom = min(run, key=lambda row: row[1])
                candidates.append({"start": run[0][0], "end": run[-1][0],
                                   "time": bottom[0], "angle": bottom[1]})
            run = []
        if angle is not None and angle <= settings.bottom_deg:
            run.append((time, angle))
    return candidates


def diagnose(samples, report, settings=Settings()):
    side = report["selected_side"]
    if side not in ("left", "right"):
        raise ValueError("A selected side is required.")
    findings = []
    for index, rep in enumerate(report["repetitions"], 1):
        rows = [(time, knees[side][0] if knees[side] else None)
                for time, _, knees in samples
                if rep["start_seconds"] <= time <= rep["completed_seconds"]]
        bottoms = bottom_candidates(rows, settings)
        rises = []
        for left, right in zip(bottoms, bottoms[1:]):
            middle = [(time, angle) for time, angle in rows
                      if left["end"] < time < right["start"]]
            valid = [(time, angle) for time, angle in middle if angle is not None]
            if not valid:
                continue
            rise_hold = longest_hold(middle, settings.descent_deg, settings.max_gap_seconds)
            if rise_hold + 1e-9 < settings.hold_seconds:
                continue
            peak_time, peak = max(valid, key=lambda row: row[1])
            standing_hold = longest_hold(middle, settings.standing_deg, settings.max_gap_seconds)
            rises.append({
                "first_bottom": left, "next_bottom": right,
                "peak_time": peak_time, "max_knee_deg": peak,
                "standing_hold_seconds": standing_hold,
                "rise_hold_seconds": rise_hold,
                "standing_confirmed": standing_hold + 1e-9 >= settings.hold_seconds,
                "missing_samples": sum(angle is None for _, angle in middle),
            })
        if rises:
            findings.append({"completed_rep_index": index,
                             "start_seconds": rep["start_seconds"],
                             "completed_seconds": rep["completed_seconds"],
                             "intermediate_rises": rises})
    return {"diagnostic_only": True, "missing_repetitions_confirmed": False,
            "criteria": asdict(settings),
            "criterion_note": "Two observed bottom holds separated by a sustained rise to descent_deg.",
            "suspected_interval_count": len(findings), "suspected_intervals": findings}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("angles", type=Path)
    parser.add_argument("poses", type=Path)
    parser.add_argument("reps", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists() or args.output.resolve() in {
        path.resolve() for path in (args.angles, args.poses, args.reps)
    }:
        parser.error("Choose a new output path.")
    report = json.loads(args.reps.read_text(encoding="utf-8-sig"))
    parameters = report.get("parameters", {})
    settings = Settings(**{key: parameters[key] for key in asdict(Settings()) if key in parameters})
    result = diagnose(aligned_samples(load_jsonl(args.angles), load_jsonl(args.poses)),
                      report, settings)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("x", encoding="utf-8") as stream:
        json.dump(result, stream, indent=2, allow_nan=False)
        stream.write("\n")


if __name__ == "__main__":
    main()
