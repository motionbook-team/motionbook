import { isPlankObservation } from "./analysisResultKinds.js";
import { adaptPlankReport } from "./plankReportAdapter.js";

export const REPORT_ANALYSIS_MODES = Object.freeze({
  PRECISION: "PRECISION",
  COMMON_COMPARISON: "COMMON_COMPARISON",
  MODEL_INFERENCE: "MODEL_INFERENCE",
});

export function validateReportResult(result, analysisId, status) {
  if (isPlankObservation(result)) {
    return (
      String(result.analysisId) === String(analysisId) &&
      ["COMPLETED", "NOT_COMPARABLE"].includes(status) &&
      Array.isArray(result.feedback) &&
      result.feedback.every(
        (text) => typeof text === "string" && text.trim(),
      ) &&
      adaptPlankReport(result, status).valid
    );
  }
  return Boolean(
    result &&
    String(result.analysisId) === String(analysisId) &&
    Object.values(REPORT_ANALYSIS_MODES).includes(result.analysisMode) &&
    ((typeof result.exerciseId === "string" && result.exerciseId.trim()) ||
      (result.analysisMode === REPORT_ANALYSIS_MODES.COMMON_COMPARISON &&
        result.exerciseId == null)) &&
    (result.analysisMode === REPORT_ANALYSIS_MODES.MODEL_INFERENCE
      ? result.modelFamily === "XGBOOST" &&
        typeof result.modelVersion === "string" &&
        Boolean(result.modelVersion.trim()) &&
        typeof result.predictedLabel === "string" &&
        Boolean(result.predictedLabel.trim()) &&
        typeof result.confidence === "number" &&
        Number.isFinite(result.confidence) &&
        result.confidence >= 0 &&
        result.confidence <= 1 &&
        typeof result.poseQuality === "number" &&
        Number.isFinite(result.poseQuality) &&
        result.poseQuality >= 0 &&
        result.poseQuality <= 1
      : typeof result.score === "number" &&
        Number.isFinite(result.score) &&
        result.score >= 0 &&
        result.score <= 100) &&
    Array.isArray(result.feedback) &&
    result.feedback.length > 0 &&
    result.feedback.every(
      (message) => typeof message === "string" && message.trim(),
    ),
  );
}

export function isUsableCommonReference(reference, accessible = undefined) {
  return Boolean(
    reference &&
    reference.referenceId &&
    reference.processingStatus === "READY" &&
    !reference.hidden &&
    (accessible === undefined
      ? reference.accessMode
        ? reference.accessMode === "FREE"
        : Number(reference.priceKrw) === 0
      : accessible === true),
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
