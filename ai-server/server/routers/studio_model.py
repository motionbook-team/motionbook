"""Separate XGBoost studio inference; existing expert comparison endpoints are untouched."""
import json
import logging
from pathlib import Path
from typing import Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

from server.studio_features import SAMPLE_FPS, features_from_pose
from server.studio_models import EXERCISES, load_manifest, model_status, predict

LOG = logging.getLogger("motionbook.studio")


class StudioRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    schemaVersion: Literal[1]
    analysisId: UUID
    exerciseId: str
    userVideoPath: Path
    workDir: Path


def create_studio_router(validate_path, busy, root, failure):
    router = APIRouter()

    @router.get("/internal/studio/models")
    def models():
        return model_status()

    @router.post("/internal/analyze/model")
    def analyze_model(body: StudioRequest):
        if body.exerciseId not in EXERCISES:
            raise failure(422, "INVALID_EXERCISE", "지원하지 않는 운동입니다.")
        try:
            load_manifest(body.exerciseId)
            import xgboost
        except (FileNotFoundError, ValueError, ImportError) as exc:
            raise failure(503, "MODEL_UNAVAILABLE", "해당 운동의 학습 모델이 준비되지 않았습니다.") from exc
        source = validate_path(body.userVideoPath)
        if source.suffix.lower() not in {".mp4", ".mov", ".webm"}:
            raise failure(422, "INVALID_VIDEO", "지원하지 않는 영상 형식입니다.")
        work = validate_path(body.workDir, required=False)
        expected = (root / "analysis-runs" / str(body.analysisId)).resolve()
        if work != expected:
            raise failure(422, "INVALID_WORKDIR", "분석 작업 경로가 올바르지 않습니다.")
        if not busy.acquire(blocking=False):
            raise failure(503, "BUSY", "다른 영상이 분석 중입니다.", retryable=True)
        try:
            try:
                work.mkdir(parents=True, exist_ok=False)
            except FileExistsError as exc:
                raise failure(422, "DUPLICATE_ANALYSIS", "이미 사용한 분석 번호입니다.") from exc
            pose_file = work / "user-pose.json"
            from analyze_pose import analyze
            analyze(source, pose_file, sample_fps=SAMPLE_FPS)
            pose = json.loads(pose_file.read_text(encoding="utf-8"))
            features, quality = features_from_pose(pose)
            inference = predict(body.exerciseId, features)
            return {
                "schemaVersion": 1, "analysisId": body.analysisId,
                "exerciseId": body.exerciseId, "analysisMode": "MODEL_INFERENCE",
                **inference, "poseQuality": quality,
            }
        except ValueError as exc:
            if "VIDEO_REJECTED" in str(exc) or str(exc) in (
                "POSE_NOT_DETECTED", "INSUFFICIENT_FRAMES", "INVALID_POSE"
            ):
                raise failure(422, "POSE_NOT_DETECTED", "관절 인식이 부족합니다. 촬영 가이드를 확인해 주세요.") from exc
            LOG.exception("Studio input/model invalid: %s", body.analysisId)
            raise failure(500, "MODEL_INFERENCE_FAILED", "자체 AI 분석 결과가 올바르지 않습니다.") from exc
        except Exception as exc:
            if isinstance(exc, failure):
                raise
            LOG.exception("Studio inference failed: %s", body.analysisId)
            raise failure(500, "MODEL_INFERENCE_FAILED", "자체 AI 분석에 실패했습니다.") from exc
        finally:
            busy.release()
    return router
