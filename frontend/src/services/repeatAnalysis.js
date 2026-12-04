import { isPlankObservation } from "./analysisResultKinds.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Result responses may omit status; their caller has already validated the result.
// History records carry status, so never offer a new run for an in-progress job.
export function getRepeatAnalysisPath(analysis) {
  const mode = analysis?.analysisMode;
  const unclassifiedCommon =
    mode === "COMMON_COMPARISON" && analysis?.exerciseId == null;
  if (
    typeof analysis?.referenceId !== "string" ||
    !uuid.test(analysis.referenceId) ||
    (!unclassifiedCommon &&
      (typeof analysis?.exerciseId !== "string" ||
        !analysis.exerciseId.trim())) ||
    (analysis.status !== undefined &&
      analysis.status !== "COMPLETED" &&
      !(analysis.status === "NOT_COMPARABLE" && isPlankObservation(analysis)))
  )
    return null;
  if (mode === "COMMON_COMPARISON") {
    // ComparePage now always routes SQUAT to precision, so do not misrepresent
    // an old common-comparison record as a repeat of the same analysis method.
    if (analysis.exerciseId === "SQUAT") return null;
  } else if (mode === "PRECISION") {
    // Match the existing ComparePage precision eligibility without changing it.
    if (!["SQUAT", "PLANK"].includes(analysis.exerciseId)) return null;
  } else return null;

  return (
    "/compare?" +
    new URLSearchParams({
      referenceId: analysis.referenceId,
      mode,
    }).toString()
  );
}
