const precisionExercises = new Set(["PUSHUP", "SQUAT"]);

export function isPrecisionSupported(exerciseId) {
  return precisionExercises.has(exerciseId);
}

export function isUsablePrecisionReference(reference, exerciseId) {
  return Boolean(
    reference &&
    reference.exerciseId === exerciseId &&
    reference.processingStatus === "READY" &&
    !reference.hidden &&
    Number(reference.priceKrw) === 0,
  );
}

export function validatePrecisionResult(result, run) {
  return Boolean(
    result &&
    run &&
    String(result.analysisId) === String(run.analysisId) &&
    result.analysisMode === "PRECISION" &&
    result.exerciseId === run.exerciseId &&
    Number.isFinite(result.score) &&
    result.score >= 0 &&
    result.score <= 100 &&
    Array.isArray(result.feedback) &&
    result.feedback.length > 0 &&
    result.feedback.every(
      (message) => typeof message === "string" && message.trim(),
    ),
  );
}
