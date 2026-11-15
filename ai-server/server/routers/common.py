"""Version 2 generic expert-video comparison API."""
import logging
from pathlib import Path
from uuid import UUID
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from server.common.engine import ComparisonError, run

LOGGER = logging.getLogger("motionbook.ai.common")
router = APIRouter()


class CommonRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    schemaVersion: Literal[2]
    analysisId: UUID
    referenceId: UUID
    exerciseId: str | None = None
    analysisMode: Literal["COMMON_COMPARISON"]
    userVideoPath: Path
    referenceProfilePath: Path
    workDir: Path
    options: dict[str, Any] = Field(default_factory=dict)


class CommonResponse(BaseModel):
    schemaVersion: Literal[2] = 2
    analysisId: UUID
    exerciseId: str | None = None
    analysisMode: Literal["COMMON_COMPARISON"] = "COMMON_COMPARISON"
    score: float = Field(ge=0, le=100, allow_inf_nan=False)
    feedback: list[str] = Field(min_length=1)
    confidence: float = Field(ge=0, le=1, allow_inf_nan=False)
    mode: Literal["DYNAMIC", "STATIC"]
    differences: list[dict[str, Any]]
    profileVersion: int


@router.post("/internal/analyze/common", response_model=CommonResponse)
def analyze_common(body: CommonRequest):
    # Lazy import preserves the existing v1 precision analysis API and its tests.
    from server.app import ROOT, BUSY, Failure, validate_path
    if not BUSY.acquire(blocking=False):
        raise Failure(503, "BUSY", "Another analysis is running.", retryable=True)
    try:
        video = validate_path(body.userVideoPath)
        profile = validate_path(body.referenceProfilePath)
        if video.suffix.lower() not in {".mp4", ".mov", ".webm"}:
            raise Failure(422, "INVALID_INPUT", "Unsupported video format.")
        expected_profile = (ROOT / "profiles" / f"{body.referenceId}.json").resolve()
        if profile != expected_profile:
            raise Failure(422, "INVALID_INPUT", "Reference profile path mismatch.")
        work_dir = validate_path(body.workDir, required=False)
        if work_dir != (ROOT / "analysis-runs" / str(body.analysisId)).resolve():
            raise Failure(422, "INVALID_INPUT", "Invalid work directory.")
        try:
            work_dir.mkdir(parents=True, exist_ok=False)
        except FileExistsError as exc:
            raise Failure(422, "INVALID_INPUT", "Analysis was already started.") from exc
        try:
            result = run(video, profile, work_dir)
        except ComparisonError as exc:
            raise Failure(422, exc.code, str(exc)) from exc
        except Exception as exc:
            LOGGER.exception("Common comparison failed for %s", body.analysisId)
            raise Failure(500, "ANALYSIS_ERROR", "Video comparison failed.") from exc
        return CommonResponse(
            analysisId=body.analysisId, exerciseId=body.exerciseId, **result
        )
    finally:
        BUSY.release()
