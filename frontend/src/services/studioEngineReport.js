// Local research result handoff; no invented scores or server database claims.
export const STUDIO_REPORT_PREFIX = "motionbook:studio-engine-report:";
export function isStudioEngineResult(value) {
  return Boolean(
    value?.status === "COMPLETED" &&
    value?.researchOnly === true &&
    value?.modelName === "YOLO26n + kinematic8" &&
    (["NORMAL", "ERROR"].includes(value?.predictedLabel) ||
      (value?.predictedLabel === "REVIEW_NEEDED" &&
        value?.classificationApplicable === false &&
        ([
          "HIP_LOW_SUSPECTED",
          "HIP_HIGH_SUSPECTED",
          "SHALLOW_DEPTH_SUSPECTED",
          "ELBOW_FLARE_SUSPECTED",
          "ELBOW_TUCKED_SUSPECTED",
          "LOWER_BODY_ONLY_SUSPECTED",
          "ARM_ASYMMETRY_SUSPECTED",
          "HEAD_ALIGNMENT_SUSPECTED",
        ].includes(value?.coaching?.code) ||
          value?.coachingItems?.some?.((item) =>
            [
              "HIP_LOW_SUSPECTED",
              "HIP_HIGH_SUSPECTED",
              "SHALLOW_DEPTH_SUSPECTED",
              "ELBOW_FLARE_SUSPECTED",
              "ELBOW_TUCKED_SUSPECTED",
              "LOWER_BODY_ONLY_SUSPECTED",
              "ARM_ASYMMETRY_SUSPECTED",
              "HEAD_ALIGNMENT_SUSPECTED",
            ].includes(item?.code),
          ))) ||
      (value?.predictedLabel === "UNSUPPORTED_VARIANT" &&
        value?.movementType === "KNEE_PUSHUP_SUSPECTED" &&
        value?.classificationApplicable === false &&
        value?.movementEvidence?.suspected === true)) &&
    Number.isFinite(value?.poseCoverage) &&
    value.poseCoverage >= 0 &&
    value.poseCoverage <= 1 &&
    value.modelMetrics &&
    Number.isInteger(value.modelMetrics.sampledFrames) &&
    value.modelMetrics.sampledFrames > 0,
  );
}
export function saveStudioEngineReport(result, filename) {
  if (!isStudioEngineResult(result))
    throw new Error("분석 결과가 올바르지 않습니다.");
  const id = crypto.randomUUID();
  sessionStorage.setItem(
    STUDIO_REPORT_PREFIX + id,
    JSON.stringify({
      id,
      createdAt: new Date().toISOString(),
      filename: filename || "",
      result,
    }),
  );
  return id;
}
export function loadStudioEngineReport(id) {
  if (!/^[0-9a-f-]{36}$/i.test(id || "")) return null;
  try {
    const item = JSON.parse(
      sessionStorage.getItem(STUDIO_REPORT_PREFIX + id) || "null",
    );
    if (item?.id !== id || !isStudioEngineResult(item.result)) return null;
    return item;
  } catch {
    return null;
  }
}
