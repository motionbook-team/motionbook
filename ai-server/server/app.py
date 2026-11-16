"""Local-only FastAPI adapter for exercise-specific analyzers."""
import logging
import os
import re
from pathlib import Path
from threading import BoundedSemaphore
from typing import Any, Literal
from uuid import UUID

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from server.analyzers.pushup import PushupError, run as analyze_pushup
from server.analyzers.squat import run as analyze_squat

LOGGER = logging.getLogger("motionbook.ai")
ROOT = Path(os.environ.get(
    "MOTIONBOOK_AI_UPLOAD_ROOT",
    str(Path(__file__).resolve().parents[2] / "backend" / "uploads"),
)).resolve()
BUSY = BoundedSemaphore(1)

# Add another exercise here after its analyzer is ready. Do not edit existing analyzers.
ANALYZERS = {"PUSHUP": analyze_pushup, "SQUAT": analyze_squat}
EXERCISE_CODE = re.compile(r"[A-Z][A-Z0-9_]{1,31}\Z")
app = FastAPI(title="MotionBook internal analyzer", version="1.0.0",
              docs_url=None, redoc_url=None)


class AnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    schemaVersion: Literal[1]
    analysisId: UUID
    exerciseId: str
    referenceId: UUID
    userVideoPath: Path
    referenceVideoPath: Path
    referencePosePath: Path | None = None
    referenceProfilePath: Path | None = None
    workDir: Path
    options: dict[str, Any] = Field(default_factory=dict)


class AnalyzeResponse(BaseModel):
    schemaVersion: Literal[1] = 1
    analysisId: UUID
    exerciseId: str
    score: float = Field(ge=0, le=100, allow_inf_nan=False)
    feedback: list[str] = Field(min_length=1)
    squatDetails: dict[str, Any] | None = None


class Failure(Exception):
    def __init__(self, status: int, code: str, message: str, retryable: bool = False):
        super().__init__(message)
        self.status = status
        self.code = code
        self.retryable = retryable


@app.exception_handler(Failure)
def on_failure(_request: Request, exc: Failure):
    return JSONResponse(status_code=exc.status, content={
        "code": exc.code, "message": str(exc), "retryable": exc.retryable,
    })


@app.exception_handler(RequestValidationError)
def on_invalid_request(_request: Request, _exc: RequestValidationError):
    return JSONResponse(status_code=422, content={
        "code": "INVALID_INPUT", "message": "분석 요청의 형식이 올바르지 않습니다.",
        "retryable": False,
    })


def validate_path(path: Path, *, required: bool = True) -> Path:
    resolved = path.resolve(strict=False)
    if not resolved.is_relative_to(ROOT):
        raise Failure(422, "INVALID_INPUT", "허용되지 않은 파일 경로입니다.")
    if required and not resolved.is_file():
        raise Failure(404, "FILE_NOT_FOUND", "분석 파일을 찾을 수 없습니다.")
    return resolved


@app.get("/internal/health")
def health():
    return {"status": "ok", "schemaVersion": 1}


@app.post("/internal/analyze", response_model=AnalyzeResponse, response_model_exclude_unset=True)
def analyze(body: AnalyzeRequest):
    if not EXERCISE_CODE.fullmatch(body.exerciseId):
        raise Failure(422, "INVALID_INPUT", "운동 코드 형식이 올바르지 않습니다.")
    run = ANALYZERS.get(body.exerciseId)
    if run is None:
        raise Failure(503, "MODEL_UNAVAILABLE", "이 운동 분석기는 아직 준비되지 않았습니다.")
    body.userVideoPath = validate_path(body.userVideoPath)
    if body.options.get("studioDemo") is True:
        # Only the exact bundled Studio push-up video is allowed outside uploads.
        studio_root = Path(os.environ.get(
            "MOTIONBOOK_STUDIO_DEMO_DIR",
            str(Path(__file__).resolve().parents[2] / "motion"),
        )).resolve()
        expected = (studio_root / "push_up.mp4").resolve()
        if body.exerciseId != "PUSHUP" or body.referenceVideoPath.resolve() != expected:
            raise Failure(422, "INVALID_INPUT", "Invalid Studio demo reference path.")
        if not expected.is_file():
            raise Failure(404, "FILE_NOT_FOUND", "Studio demo video is not available.")
        body.referenceVideoPath = expected
    else:
        body.referenceVideoPath = validate_path(body.referenceVideoPath)
    if body.userVideoPath.suffix.lower() not in {".mp4", ".mov", ".webm"}:
        raise Failure(422, "INVALID_INPUT", "지원하지 않는 영상 형식입니다.")
    if body.referenceVideoPath.suffix.lower() not in {".mp4", ".mov", ".webm"}:
        raise Failure(422, "INVALID_INPUT", "지원하지 않는 영상 형식입니다.")
    if body.referencePosePath is not None:
        body.referencePosePath = validate_path(body.referencePosePath)
    if body.referenceProfilePath is not None:
        body.referenceProfilePath = validate_path(body.referenceProfilePath)
    body.workDir = validate_path(body.workDir, required=False)
    expected = (ROOT / "analysis-runs" / str(body.analysisId)).resolve()
    if body.workDir != expected:
        raise Failure(422, "INVALID_INPUT", "분석별 작업 경로가 올바르지 않습니다.")
    if not BUSY.acquire(blocking=False):
        raise Failure(503, "BUSY", "이미 다른 영상을 분석 중입니다.", retryable=True)
    try:
        try:
            body.workDir.mkdir(parents=True, exist_ok=False)
        except FileExistsError as exc:
            raise Failure(422, "INVALID_INPUT", "이미 사용한 분석 작업 번호입니다.") from exc
        result = run(body)
        if body.exerciseId != "SQUAT":
            result = {key: value for key, value in result.items() if key != "squatDetails"}
        return AnalyzeResponse(
            schemaVersion=1, analysisId=body.analysisId, exerciseId=body.exerciseId, **result
        )
    except PushupError as exc:
        raise Failure(422, exc.code, str(exc)) from exc
    except ValueError as exc:
        if "VIDEO_REJECTED" in str(exc):
            raise Failure(422, "POSE_NOT_DETECTED", "동작이 충분히 확인되지 않습니다.") from exc
        LOGGER.exception("Invalid analyzer result")
        raise Failure(500, "ANALYSIS_ERROR", "분석 중 오류가 발생했습니다.") from exc
    except Failure:
        raise
    except Exception as exc:
        LOGGER.exception("Analysis failed for %s", body.analysisId)
        raise Failure(500, "ANALYSIS_ERROR", "분석을 완료하지 못했습니다.") from exc
    finally:
        BUSY.release()


# Version 2 service comparison is independent of exercise adapters.
from server.routers.common import router as common_router
from server.routers.precision import precision_router
app.include_router(common_router)
app.include_router(precision_router(analyze, AnalyzeResponse))
from server.routers.studio_model import create_studio_router
app.include_router(create_studio_router(validate_path, BUSY, ROOT, Failure))
