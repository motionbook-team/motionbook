export const studioExerciseCodes = Object.freeze(["SQUAT", "PUSHUP", "PLANK"]);

export function validateStudioModelResult(result, run) {
  return Boolean(
    result &&
    run &&
    String(result.analysisId) === String(run.analysisId) &&
    result.exerciseId === run.exerciseId &&
    result.analysisMode === "MODEL_INFERENCE" &&
    result.modelFamily === "XGBOOST" &&
    typeof result.modelVersion === "string" &&
    result.modelVersion.trim() &&
    typeof result.predictedLabel === "string" &&
    result.predictedLabel.trim() &&
    Number.isFinite(result.confidence) &&
    result.confidence >= 0 &&
    result.confidence <= 1 &&
    Number.isFinite(result.poseQuality) &&
    result.poseQuality >= 0 &&
    result.poseQuality <= 1 &&
    Array.isArray(result.feedback) &&
    result.feedback.length > 0 &&
    result.feedback.every(
      (message) => typeof message === "string" && message.trim(),
    ),
  );
}

export function isStudioModelReady(model) {
  return Boolean(
    model?.ready && model.modelFamily === "XGBOOST" && model.modelVersion,
  );
}
