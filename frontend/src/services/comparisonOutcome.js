import { analysisApi } from "./analyses.js";
import { isPlankObservation } from "./analysisResultKinds.js";
import { validateReportResult } from "./analysisReport.js";

export async function comparisonOutcome(
  analysisId,
  state,
  { api = analysisApi, signal } = {},
) {
  if (String(state.analysisId) !== String(analysisId))
    throw new Error("분석 상태 식별자가 일치하지 않습니다.");
  const path = "/report?analysisId=" + encodeURIComponent(analysisId);
  if (state.status === "COMPLETED") return { path };
  if (state.status === "NOT_COMPARABLE") {
    // Status alone cannot identify an observation result. Probe the existing
    // result API; old backends legitimately return 409 for this terminal state.
    try {
      const result = await api.result(analysisId, { signal });
      if (String(result?.analysisId) !== String(analysisId))
        throw new Error("분석 결과 식별자가 일치하지 않습니다.");
      if (
        isPlankObservation(result) &&
        validateReportResult(result, analysisId, state.status)
      )
        return { path };
    } catch (error) {
      if (![404, 409].includes(error.status)) throw error;
    }
    return {
      notice:
        state.errorMessage ||
        "관측 자료를 충분히 비교할 수 없습니다. 분석 실행 실패나 0점을 의미하지 않습니다.",
    };
  }
  if (state.status === "FAILED")
    return {
      error: state.errorMessage || "분석에 실패했습니다. 다시 시도해 주세요.",
    };
  return {};
}

export async function withSubmissionLock(lock, operation) {
  if (lock.current) return;
  lock.current = true;
  try {
    return await operation();
  } finally {
    lock.current = false;
  }
}
