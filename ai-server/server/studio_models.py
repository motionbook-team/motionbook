"""XGBoost studio registry and inference: no fallback to rules or fake scores."""
import json
import os
from pathlib import Path

from server.studio_features import FEATURE_NAMES, FEATURE_SCHEMA

EXERCISES = ("SQUAT", "PUSHUP", "PLANK")
ROOT = Path(os.environ.get(
    "MOTIONBOOK_STUDIO_MODEL_DIR",
    str(Path(__file__).resolve().parents[1] / "models"),
)).resolve()

LABEL_MESSAGES = {
    "NORMAL": "학습된 정상 자세 패턴과 유사합니다.",
    "SHALLOW_DEPTH": "동작 깊이가 부족한 패턴으로 분류되었습니다.",
    "EXCESSIVE_FORWARD_LEAN": "상체를 과도하게 숙이는 패턴으로 분류되었습니다.",
    "HIPS_TOO_HIGH": "골반이 높게 유지되는 패턴으로 분류되었습니다.",
    "HIPS_TOO_LOW": "골반이 낮게 유지되는 패턴으로 분류되었습니다.",
    "INCOMPLETE_EXTENSION": "관절을 충분히 펴지 않는 패턴으로 분류되었습니다.",
}


def _model_paths(exercise):
    if exercise not in EXERCISES:
        raise ValueError("UNSUPPORTED_EXERCISE")
    return ROOT / exercise / "manifest.json", ROOT / exercise / "model.json"


def load_manifest(exercise):
    manifest_path, model_path = _model_paths(exercise)
    if not manifest_path.is_file() or not model_path.is_file():
        raise FileNotFoundError("학습된 XGBoost 모델이 등록되지 않았습니다.")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if (
        manifest.get("exerciseId") != exercise
        or manifest.get("modelFamily") != "XGBOOST"
        or manifest.get("featureSchema") != FEATURE_SCHEMA
        or manifest.get("featureNames") != list(FEATURE_NAMES)
        or not isinstance(manifest.get("modelVersion"), str)
        or not manifest["modelVersion"]
        or not isinstance(manifest.get("classes"), list)
        or len(manifest["classes"]) < 2
        or len(manifest["classes"]) != len(set(manifest["classes"]))
        or not all(isinstance(x, str) and x for x in manifest["classes"])
        or manifest.get("cameraView") not in ("SIDE", "FRONT")
    ):
        raise ValueError("MODEL_MANIFEST_INVALID")
    return manifest, model_path


def model_status():
    statuses = []
    for exercise in EXERCISES:
        try:
            manifest, path = load_manifest(exercise)
            import xgboost as xgb
            booster = xgb.Booster()
            booster.load_model(path)
            if booster.num_features() != len(FEATURE_NAMES):
                raise ValueError("MODEL_FEATURE_COUNT_MISMATCH")
            statuses.append({
                "exerciseId": exercise, "ready": True, "modelFamily": "XGBOOST",
                "modelVersion": manifest["modelVersion"],
                "cameraView": manifest["cameraView"], "message": "",
            })
        except Exception:
            statuses.append({
                "exerciseId": exercise, "ready": False, "modelFamily": "XGBOOST",
                "modelVersion": None, "cameraView": None,
                "message": "학습 모델 미등록 또는 검증 실패",
            })
    return statuses


def predict(exercise, features):
    manifest, path = load_manifest(exercise)
    import xgboost as xgb
    booster = xgb.Booster()
    booster.load_model(path)
    if booster.num_features() != len(FEATURE_NAMES):
        raise ValueError("MODEL_FEATURE_COUNT_MISMATCH")
    probabilities = booster.predict(xgb.DMatrix([features], feature_names=list(FEATURE_NAMES)))
    if len(probabilities) != 1 or len(probabilities[0]) != len(manifest["classes"]):
        raise ValueError("MODEL_OUTPUT_INVALID")
    scores = [float(score) for score in probabilities[0]]
    import math
    if any(not math.isfinite(x) or x < 0 or x > 1 for x in scores):
        raise ValueError("MODEL_OUTPUT_INVALID")
    index = max(range(len(scores)), key=scores.__getitem__)
    label = manifest["classes"][index]
    confidence = scores[index]
    messages = manifest.get("feedback", {})
    feedback = messages.get(label, LABEL_MESSAGES.get(label, f"{label} 자세 유형으로 분류되었습니다."))
    if not isinstance(feedback, str) or not feedback.strip():
        raise ValueError("MODEL_FEEDBACK_INVALID")
    return {
        "modelFamily": "XGBOOST",
        "modelVersion": manifest["modelVersion"],
        "featureSchema": FEATURE_SCHEMA,
        "predictedLabel": label,
        "confidence": round(confidence, 4),
        "feedback": [feedback],
    }
