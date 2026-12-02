"""PLANK-specific internal router without changes to scored response contracts."""
import hmac
import os
from pathlib import Path
import shutil
from threading import BoundedSemaphore, Lock
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, FastAPI, Header
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .runner import Config, RunError, Runner
from .narratives import Narratives
from .release import selected_engine


class SharedVideo(BaseModel):
    model_config = ConfigDict(extra="forbid")
    storageKey: str = Field(min_length=1, max_length=100)
    sizeBytes: int | None = Field(default=None, gt=0, strict=True)
    sha256: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")


class ReferenceVideo(BaseModel):
    model_config = ConfigDict(extra="forbid")
    referenceId: UUID
    uploadId: UUID | None = None
    file: SharedVideo | None = None

    @model_validator(mode="after")
    def one_file_source(self):
        if (self.uploadId is None) == (self.file is None):
            raise ValueError("Select exactly one reference file source")
        return self


class AnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    schemaVersion: Literal[1]
    exerciseId: Literal["PLANK"]
    analysisId: UUID
    uploadId: UUID
    userFile: SharedVideo | None = None
    reference: ReferenceVideo | None = None
    goalSeconds: float | None = Field(default=None, gt=0, le=600, allow_inf_nan=False)
    render: bool = False

    @model_validator(mode="after")
    def consistent_file_source(self):
        if self.reference is not None and (self.userFile is None) != (self.reference.file is None):
            raise ValueError("User and reference must use the same storage mode")
        return self


class Artifact(BaseModel):
    key: str
    mediaType: str
    sizeBytes: int
    sha256: str


class ErrorDetail(BaseModel):
    code: str
    message: str
    retryable: bool


class AnalyzeResult(BaseModel):
    analysisId: UUID
    exerciseId: Literal["PLANK"]
    analysisMode: Literal["PRECISION"]
    resultKind: Literal["OBSERVATION"]
    resultSchemaVersion: Literal[1]
    algorithmVersion: str
    jobStatus: Literal["COMPLETED", "NOT_COMPARABLE", "FAILED"]
    score: None
    feedback: list[str]
    error: ErrorDetail | None
    plankDetails: dict | None
    artifacts: list[Artifact]


def error_response(error):
    return JSONResponse(status_code=error.status, content={"error": error.payload})


class PlankRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def validate(request):
            try:
                return await handler(request)
            except RequestValidationError:
                return error_response(RunError(422, "INVALID_REQUEST", "분석 요청 형식을 확인해 주세요."))

        return validate


def create_plank_router(config, *, busy=None, runner=None, narratives=None):
    engine = runner if runner is not None else Runner(config)
    available = busy if busy is not None else BoundedSemaphore(1)
    admission = Lock()
    router = APIRouter(route_class=PlankRoute)

    def authorized(key):
        return key and hmac.compare_digest(key.encode(), config.internal_key.encode())

    @router.post("/internal/analyze/precision/plank/v1", response_model=AnalyzeResult)
    def analyze(body: AnalyzeRequest, x_plank_internal_key: str | None = Header(default=None)):
        if not authorized(x_plank_internal_key):
            return error_response(RunError(401, "INTERNAL_AUTH_REQUIRED", "내부 요청 인증이 필요합니다."))
        acquired = False
        try:
            with admission:
                # A reused ID is rejected even while busy; a fresh ID is not reserved
                # unless the single execution slot is acquired.
                engine.ensure_unclaimed(body.analysisId)
                acquired = available.acquire(blocking=False)
                if not acquired:
                    return error_response(RunError(503, "BUSY", "다른 분석을 처리 중입니다.", retryable=True))
                job = engine.reserve(body)
            status, result = engine.run(body, job)
            if narratives is not None and result["jobStatus"] in ("COMPLETED", "NOT_COMPARABLE"):
                narratives.enqueue(body.analysisId)
            return JSONResponse(status_code=status, content=AnalyzeResult.model_validate(result).model_dump(mode="json"))
        except RunError as error:
            return error_response(error)
        except OSError:
            return error_response(RunError(500, "RESULT_STORAGE_UNAVAILABLE", "분석 저장소를 사용할 수 없습니다."))
        finally:
            if acquired:
                available.release()
    if narratives is not None:
        @router.get("/internal/analyses/{analysis_id}/plank-narrative/v1")
        def narrative(analysis_id: UUID, view: Literal["summary", "detail"] = "summary",
                      x_plank_internal_key: str | None = Header(default=None)):
            if not authorized(x_plank_internal_key):
                return error_response(RunError(401, "INTERNAL_AUTH_REQUIRED", "내부 요청 인증이 필요합니다."))
            try:
                return narratives.lookup(analysis_id, view)
            except (OSError, RuntimeError, ValueError, TypeError):
                return {"status": "FAILED"}
    return router


def attach_plank(app, *, upload_root, busy):
    """Add the route when explicitly enabled; each host should call this once."""
    if os.environ.get("MOTIONBOOK_PLANK_ENABLED") != "1":
        return
    module = Path(__file__).resolve()
    prototype, approved = selected_engine(os.environ)
    config = Config(
        root=Path(os.environ.get("MOTIONBOOK_PLANK_RUN_ROOT") or (upload_root / "plank-runtime")),
        prototype=prototype,
        model=Path(os.environ.get("MOTIONBOOK_POSE_MODEL") or (module.parents[3] / "yolo26n-pose.pt")),
        ffprobe=Path(os.environ.get("MOTIONBOOK_FFPROBE") or shutil.which("ffprobe") or "ffprobe"),
        ffmpeg=Path(os.environ.get("MOTIONBOOK_FFMPEG") or shutil.which("ffmpeg") or "ffmpeg"),
        internal_key=os.environ.get("MOTIONBOOK_PLANK_INTERNAL_KEY", ""),
        shared_upload_root=upload_root,
    )
    runner = Runner(config)
    if runner.prototype_sha != approved:
        raise ValueError("PLANK runner fingerprint mismatch")
    narratives = Narratives(runner.runs)
    app.router.add_event_handler("shutdown", narratives.close)
    app.include_router(create_plank_router(config, busy=busy, runner=runner, narratives=narratives))
