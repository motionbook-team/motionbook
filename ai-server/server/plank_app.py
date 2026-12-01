"""Isolated PLANK-only FastAPI entry point for local MotionBook execution."""
from fastapi import FastAPI

from server.app import BUSY, ROOT
from server.plank.api import attach_plank

app = FastAPI(title="MotionBook PLANK internal analyzer", docs_url=None, redoc_url=None, openapi_url=None)
attach_plank(app, upload_root=ROOT, busy=BUSY)
