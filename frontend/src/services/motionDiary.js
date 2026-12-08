import { analysisApi } from "./analyses.js";
import { withoutDisplayScore } from "./userFeedback.js";
import { hasAnalysisScore } from "./analysisHistory.js";
import { formatFeedbackMessages } from "../data/analysisReport.js";

export const exerciseNames = Object.freeze({
  SQUAT: "스쿼트",
  PUSHUP: "푸시업",
  PLANK: "플랭크",
});

export function diaryRecords(items, exercise = "ALL") {
  return items
    .filter((item) => exercise === "ALL" || item.exerciseId === exercise)
    .slice()
    .sort(
      (left, right) =>
        Date.parse(right.createdAt) - Date.parse(left.createdAt) ||
        right.analysisId.localeCompare(left.analysisId),
    );
}

export const hasDiaryScore = hasAnalysisScore;

export function diarySummary(items) {
  const scored = items.filter(hasDiaryScore);
  return {
    latestRecord: items[0] ?? null,
    completedCount: items.filter((item) => item.status === "COMPLETED").length,
    latest: scored[0] ?? null,
    previous: scored[1] ?? null,
    feedbackRecord: items.find((item) => item.status === "COMPLETED") ?? null,
    // PR #17 provides neither reference identity nor a scoring-criteria revision.
    // Equal exercise/mode or JSON schema versions do not establish comparability.
    comparisonReason:
      scored.length < 2
        ? "점수가 있는 완료 기록이 2개 이상 필요합니다."
        : "기준 영상과 채점 기준의 동일성을 확인할 수 없어 점수 변화 그래프와 증감 계산을 보류합니다.",
  };
}

// Recent-feedback presentation only; saved results and detailed reports stay intact.
export function summarizeDiaryFeedback(result) {
  const normalize = (message) => {
    if (typeof message !== "string") return "";
    const original = message.trim().replace(/^\d+\s*회차\s*·\s*/, "");
    const formatted = original.startsWith("전문가 비교 ·")
      ? original
      : (formatFeedbackMessages([message], true)[0] ?? "");
    return withoutDisplayScore(formatted);
  };
  const classified =
    result.exerciseId === "SQUAT" && result.analysisMode === "PRECISION"
      ? result.squatDetails?.feedback
      : null;
  const groups = [
    ["improvements", "개선할 점", classified?.improvements],
    ["strengths", "잘한 점", classified?.strengths],
    ["tips", "다음 운동 팁", classified?.tips],
    [
      "expert-comparison",
      "전문가 영상 비교 피드백",
      classified?.expertComparison,
    ],
    ["general", "", result.feedback],
  ];
  const seen = new Set();
  const sections = [];
  let remaining = 5;
  for (const [key, title, source] of groups) {
    const messages = [];
    for (const message of Array.isArray(source) ? source : []) {
      const text = normalize(message);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      if (remaining > 0) {
        messages.push(text);
        remaining--;
      }
    }
    if (messages.length) sections.push({ key, title, messages });
  }
  return { sections, total: seen.size };
}

export async function fetchDiaryFeedback(item, { signal } = {}) {
  const result = await analysisApi.result(item.analysisId, { signal });
  if (
    !result ||
    result.analysisId !== item.analysisId ||
    result.exerciseId !== item.exerciseId ||
    result.analysisMode !== item.analysisMode ||
    !Array.isArray(result.feedback) ||
    !result.feedback.every((text) => typeof text === "string" && text.trim())
  ) {
    throw new Error("피드백 응답을 확인할 수 없습니다.");
  }
  return {
    feedback: result.feedback,
    feedbackSummary: summarizeDiaryFeedback(result),
  };
}
