export const analysisStatusLabels = Object.freeze({
  QUEUED: "분석 대기",
  EXTRACTING: "관절 추출",
  COMPARING: "유사도 계산",
  COMPLETED: "분석 완료",
  FAILED: "분석 오류",
  NOT_COMPARABLE: "비교 불가",
});

export const isAnalysisTerminal = (status) =>
  ["COMPLETED", "FAILED", "NOT_COMPARABLE"].includes(status);
