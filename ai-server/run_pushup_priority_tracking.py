"""Run the existing 14 priority videos through the research-only tracking path."""
from __future__ import annotations
import argparse
import csv
import json
import re
from pathlib import Path
from analyze_pose_tracked import analyze_tracked


def safe_name(value: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "__", value.replace("/", "__").replace("\\", "__"))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--research-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--tracker", default="tracktrack.yaml",
                        choices=["tracktrack.yaml", "botsort.yaml", "bytetrack.yaml"])
    parser.add_argument("--sample-fps", type=float, default=5.0)
    parser.add_argument("--imgsz", type=int, default=416)
    parser.add_argument("--torch-threads", type=int, default=1)
    parser.add_argument("--device", default=None)
    args = parser.parse_args()

    priority_file = args.research_dir / "manual-review-priority.csv"
    if not priority_file.is_file():
        raise FileNotFoundError(priority_file)
    source_root = args.research_dir.parent
    args.output_dir.mkdir(parents=True, exist_ok=True)
    rows = list(csv.DictReader(priority_file.open(encoding="utf-8-sig", newline="")))
    results = []
    for index, row in enumerate(rows, 1):
        relative = row["video"].replace("/", "\\")
        video = source_root / relative
        stem = safe_name(row["video"])
        output = args.output_dir / f"{stem}.tracked-v2.json"
        overlay = args.output_dir / f"{stem}.overlay.mp4"
        try:
            data = analyze_tracked(
                video=video, output=output, sample_fps=args.sample_fps,
                tracker=args.tracker, overlay_path=overlay, device=args.device,
                imgsz=args.imgsz, torch_threads=args.torch_threads,
            )
            summary = data["summary"]
            results.append({
                "video": row["video"], "priority": row["priority"], "status": "OK",
                "selectedTrackId": data["selectedTrackId"],
                "selectionMode": data["targetSelectionMode"],
                "selectionRequired": data["targetSelectionRequired"],
                "sampleCount": summary["sampleCount"],
                "trackPresenceRatio": summary["trackPresenceRatio"],
                "usablePoseRatio": summary["usablePoseRatio"],
                "trackingFrames": summary["trackingFrames"],
                "occludedFrames": summary["occludedFrames"],
                "lostFrames": summary["lostFrames"],
                "ambiguousFrames": summary["ambiguousFrames"],
                "json": str(output), "overlay": str(overlay), "error": "",
            })
            print(f"[{index}/{len(rows)}] OK {row['video']} | "
                  f"track={summary['trackPresenceRatio']:.3f} "
                  f"pose={summary['usablePoseRatio']:.3f} "
                  f"selection={data['targetSelectionMode']}")
        except Exception as exc:
            results.append({
                "video": row["video"], "priority": row["priority"], "status": "ERROR",
                "selectedTrackId": "", "selectionMode": "", "selectionRequired": "",
                "sampleCount": 0, "trackPresenceRatio": 0, "usablePoseRatio": 0,
                "trackingFrames": 0, "occludedFrames": 0, "lostFrames": 0,
                "ambiguousFrames": 0, "json": "", "overlay": "", "error": repr(exc),
            })
            print(f"[{index}/{len(rows)}] ERROR {row['video']} | {exc}")

    summary_json = args.output_dir / "priority-tracking-summary.json"
    summary_csv = args.output_dir / "priority-tracking-summary.csv"
    summary_json.write_text(json.dumps({
        "schemaVersion": 1, "tracker": args.tracker, "sampleFps": args.sample_fps,
        "imageSize": args.imgsz, "torchThreads": args.torch_threads,
        "videoCount": len(rows), "results": results,
        "humanReviewRequired": True,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    with summary_csv.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(results[0].keys()) if results else [])
        writer.writeheader()
        writer.writerows(results)
    ok = sum(r["status"] == "OK" for r in results)
    print(f"SUMMARY {ok}/{len(rows)} videos processed; human overlay review still required.")
    print(summary_json)
    print(summary_csv)
    return 0 if ok == len(rows) else 2


if __name__ == "__main__":
    raise SystemExit(main())
