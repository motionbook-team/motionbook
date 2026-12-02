export const isPlankObservation = (item) =>
  item?.analysisMode === "PRECISION" &&
  item.exerciseId === "PLANK" &&
  item.resultKind === "OBSERVATION";

export const hasAnalysisScore = (item) =>
  !isPlankObservation(item) &&
  item?.status === "COMPLETED" &&
  typeof item.score === "number" &&
  Number.isFinite(item.score) &&
  item.score >= 0 &&
  item.score <= 100;

export const canOpenAnalysisReport = (item) =>
  isPlankObservation(item)
    ? item.score === null &&
      ["COMPLETED", "NOT_COMPARABLE"].includes(item.status)
    : hasAnalysisScore(item);
