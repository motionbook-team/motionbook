import { analysisApi } from "./analyses.js";
import { isPlankObservation } from "./analysisHistory.js";
import { validateReportResult } from "./analysisReport.js";
import { analysisStatusLabels } from "./analysisStatuses.js";

// Keep Studio/scored result reads unchanged. Only observation results need a
// separate public status; a 409 can also expose an actual failure/pending state.
export async function loadAnalysisReport(
  analysisId,
  { signal, api = analysisApi } = {},
) {
  const status = async () => {
    let response;
    try {
      response = await api.status(analysisId, { signal });
    } catch (error) {
      throw Object.assign(error, { source: "status" });
    }
    if (
      String(response?.analysisId) !== String(analysisId) ||
      !Object.hasOwn(analysisStatusLabels, response?.status)
    ) {
      throw Object.assign(new Error("invalid-status"), { source: "status" });
    }
    return response;
  };
  let result;
  try {
    result = await api.result(analysisId, { signal });
  } catch (error) {
    if (error.status !== 409) throw Object.assign(error, { source: "result" });
    const state = await status();
    if (state.status === "COMPLETED")
      throw Object.assign(error, { source: "result" });
    return {
      result: null,
      statusInfo: state,
      unavailable: state.status === "NOT_COMPARABLE",
    };
  }
  if (String(result?.analysisId) !== String(analysisId))
    throw Object.assign(new Error("invalid-result"), { source: "result" });
  const state = isPlankObservation(result) ? await status() : null;
  if (state && !["COMPLETED", "NOT_COMPARABLE"].includes(state.status)) {
    return { result: null, statusInfo: state };
  }
  if (!validateReportResult(result, analysisId, state?.status)) {
    throw Object.assign(new Error("invalid-result"), { source: "result" });
  }
  return { result, statusInfo: state };
}
