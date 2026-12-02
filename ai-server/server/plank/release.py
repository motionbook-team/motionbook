"""Select and verify the installed PLANK engine before opening the analysis route."""
from hashlib import file_digest, sha256
import json
from pathlib import Path

from .runner import PROTOTYPE_FILES


def selected_engine(environment):
    root = Path(__file__).resolve().parent
    profile = environment.get("MOTIONBOOK_PLANK_RELEASE_PROFILE", "baseline")
    directories = {"baseline": "engine", "candidate": "engine_candidate"}
    if profile not in directories:
        raise ValueError("Unknown PLANK engine profile")
    lock = json.loads((root / "release-lock.json").read_bytes())
    entry = lock["profiles"][profile]
    approved = environment.get("MOTIONBOOK_PLANK_APPROVED_SHA256")
    if approved is None and profile == "baseline":
        approved = entry["fingerprint"]
    if approved != entry["fingerprint"]:
        raise ValueError("PLANK engine approval does not match the selected profile")
    folder = root / directories[profile]
    digest = sha256()
    if lock["schemaVersion"] != 1 or set(entry["files"]) != set(PROTOTYPE_FILES):
        raise ValueError("Invalid PLANK release lock")
    for name in PROTOTYPE_FILES:
        path = folder / name
        if path.resolve(strict=True) != path or not path.is_file():
            raise ValueError("Invalid PLANK engine path")
        with path.open("rb") as stream:
            checksum = file_digest(stream, "sha256").hexdigest()
        if checksum != entry["files"][name]:
            raise ValueError(f"PLANK release digest mismatch: {name}")
        digest.update(name.encode() + b"\0" + bytes.fromhex(checksum))
    if digest.hexdigest() != approved:
        raise ValueError("PLANK engine fingerprint mismatch")
    return folder, approved
