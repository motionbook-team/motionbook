"""Persistent, versioned expert reference for the generic video comparator."""
import json
from pathlib import Path
from .normalize import from_pose, view_signature
from .segments import kind

PROFILE_VERSION = 2


def make_profile(pose):
    frames = from_pose(pose)
    return {
        "schemaVersion": PROFILE_VERSION,
        "engine": "COMMON_COMPARISON",
        "model": pose.get("model"),
        "kind": kind(frames),
        "coverage": pose.get("coverage"),
        "viewSignature": view_signature(pose),
        "frames": frames,
    }


def read_profile(path):
    result = json.loads(Path(path).read_text(encoding="utf-8-sig"))
    if result.get("schemaVersion") != PROFILE_VERSION or result.get("engine") != "COMMON_COMPARISON":
        raise ValueError("PROFILE_OUTDATED")
    frames = result.get("frames")
    if not isinstance(frames, list) or len(frames) < 8:
        raise ValueError("PROFILE_OUTDATED")
    return result


def save_profile(pose_path, output):
    pose = json.loads(Path(pose_path).read_text(encoding="utf-8-sig"))
    profile = make_profile(pose)
    target = Path(output)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(profile, ensure_ascii=False), encoding="utf-8")
    read_profile(target)
    return profile
