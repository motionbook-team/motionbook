"""Local-only FastAPI adapter. Spring and the shared API have no dependency on it."""
import argparse
import hmac
import os
from pathlib import Path
from threading import BoundedSemaphore
from typing import Literal
from uuid import UUID

from fastapi import FastAPI, Header
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator

from plank_runner import Config, RunError, Runner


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


def create_app(config, *, runner=None):
    engine = runner if runner is not None else Runner(config)
    available = BoundedSemaphore(1)
    app = FastAPI(title="Isolated PLANK service adapter", docs_url=None, redoc_url=None, openapi_url=None)

    @app.exception_handler(RequestValidationError)
    def invalid_body(_request, _error):
        return error_response(RunError(422, "INVALID_REQUEST", "분석 요청 형식을 확인해 주세요."))

    @app.post("/internal/analyze/precision/plank/v1", response_model=AnalyzeResult)
    def analyze(body: AnalyzeRequest, x_plank_internal_key: str | None = Header(default=None)):
        if not x_plank_internal_key or not hmac.compare_digest(x_plank_internal_key.encode(), config.internal_key.encode()):
            return error_response(RunError(401, "INTERNAL_AUTH_REQUIRED", "내부 요청 인증이 필요합니다."))
        if not available.acquire(blocking=False):
            return error_response(RunError(503, "BUSY", "다른 분석을 처리 중입니다.", retryable=True))
        try:
            status, result = engine.run(body)
            return JSONResponse(status_code=status, content=AnalyzeResult.model_validate(result).model_dump(mode="json"))
        except RunError as error:
            return error_response(error)
        except OSError:
            return error_response(RunError(500, "RESULT_STORAGE_UNAVAILABLE", "분석 저장소를 사용할 수 없습니다."))
        finally:
            available.release()

    return app


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("root", "prototype", "model", "ffprobe", "ffmpeg"):
        parser.add_argument("--" + name, required=True, type=Path)
    parser.add_argument("--port", type=int, default=8769)
    parser.add_argument("--shared-upload-root", type=Path)
    args = parser.parse_args()
    key = os.environ.get("MOTIONBOOK_PLANK_INTERNAL_KEY")
    if not key:
        parser.error("Set MOTIONBOOK_PLANK_INTERNAL_KEY in the local process environment.")
    config = Config(args.root, args.prototype, args.model, args.ffprobe, args.ffmpeg, key,
                    shared_upload_root=args.shared_upload_root)

    import uvicorn

    uvicorn.run(create_app(config), host="127.0.0.1", port=args.port, access_log=False)


if __name__ == "__main__":
    main()
