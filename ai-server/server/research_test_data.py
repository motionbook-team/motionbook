"""Optional external research fixtures for exploratory push-up regression tests."""
from pathlib import Path
import os
import unittest

RESEARCH_DATA_ROOT = Path(os.environ.get(
    "MOTIONBOOK_RESEARCH_DATA_DIR",
    Path(__file__).resolve().parents[2] / "test-data" / "research",
))
RESEARCH_POSE_DIR = RESEARCH_DATA_ROOT / "pose-10fps"
HAS_RESEARCH_DATA = RESEARCH_POSE_DIR.is_dir()

requires_research_data = unittest.skipUnless(
    HAS_RESEARCH_DATA,
    "Set MOTIONBOOK_RESEARCH_DATA_DIR to the external push-up research dataset.",
)
