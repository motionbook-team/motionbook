"""Uncached reference reconstruction is not permitted during user requests."""
from pathlib import Path

def extract_user(video: Path, output: Path):
    # Reuses the project's current YOLO26 COCO-17 extractor.
    from analyze_pose import analyze
    analyze(video, output)
    import json
    return json.loads(output.read_text(encoding="utf-8-sig"))
