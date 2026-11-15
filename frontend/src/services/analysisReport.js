export const REPORT_ANALYSIS_MODES = Object.freeze({
  PRECISION: "PRECISION",
  COMMON_COMPARISON: "COMMON_COMPARISON",
});

export function validateReportResult(result, analysisId) {
  return Boolean(
    result &&
    String(result.analysisId) === String(analysisId) &&
    Object.values(REPORT_ANALYSIS_MODES).includes(result.analysisMode) &&
    typeof result.exerciseId === "string" &&
    result.exerciseId.trim() &&
    typeof result.score === "number" &&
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

export function isUsableCommonReference(reference) {
  return Boolean(
    reference &&
    reference.referenceId &&
    reference.processingStatus === "READY" &&
    !reference.hidden &&
    Number(reference.priceKrw) === 0,
  );
}

export function isCommonDetails(details, result) {
  return Boolean(
    details &&
    details.schemaVersion === 2 &&
    details.analysisMode === REPORT_ANALYSIS_MODES.COMMON_COMPARISON &&
    String(details.analysisId) === String(result?.analysisId) &&
    details.exerciseId === result?.exerciseId &&
    Array.isArray(details.differences) &&
    typeof details.confidence === "number" &&
    Number.isFinite(details.confidence) &&
    details.confidence >= 0 &&
    details.confidence <= 1,
  );
}
