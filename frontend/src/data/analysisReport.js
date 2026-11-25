import { exercises } from "./demoData.js";

const repetitionLabels = [
  ["completed", "완료"],
  ["shallow", "얕은 시도"],
  ["incomplete", "미완료"],
];

/** FastAPI 성공 응답을 리포트에서 사용할 기록으로 변환합니다. */
export function toAnalysisReport(response) {
  const { analysisId, exerciseId, score, squatDetails } = response;
  const details = exerciseId === "SQUAT" ? squatDetails : undefined;
  const repetitions = details?.repetitions;
  const measurements = repetitionLabels.flatMap(([key, label]) => {
    const value = repetitions?.[key];
    return Number.isInteger(value) && value >= 0
      ? [{ label, value, unit: "회" }]
      : [];
  });

  return {
    id: analysisId,
    exerciseId,
    exercise:
      exercises.find(({ code }) => code === exerciseId)?.name ?? exerciseId,
    status: "completed",
    totalScore: score,
    ...(formatAnalysisDate(response.analyzedAt)
      ? { analyzedAt: response.analyzedAt }
      : {}),
    basicScore: details?.basicScore,
    expertScore: details?.expertScore,
    repetitions,
    measurements,
    feedback: details?.feedback ?? {},
    feedbackMessages: response.feedback,
  };
}

const feedbackGroups = [
  { key: "strengths", title: "잘한 점" },
  { key: "improvements", title: "개선할 점" },
  { key: "tips", title: "다음 운동 팁" },
];

export function formatFeedbackMessages(value, stripRepetition = false) {
  if (!Array.isArray(value)) return [];
  const messages = value
    .filter((message) => typeof message === "string")
    .map((message) => {
      const text = stripRepetition
        ? message.trim().replace(/^\d+\s*회차\s*·\s*/, "")
        : message.trim();
      return text
        .replace(
          /^(전문가 비교 · (?:무릎 각도|상체 기울기|깊이|타이밍)) 유사도(?=\s)/,
          "$1",
        )
        .replace(
          /^(전문가 비교 · (?:무릎 각도|상체 기울기|깊이|타이밍)\s+)(\d+(?:\.\d+)?)점/,
          (match, label, score) =>
            Number.isFinite(Number(score))
              ? `${label}${Math.round(Number(score))}점`
              : match,
        );
    })
    .filter(Boolean);
  return [...new Set(messages)];
}

const messagesFrom = formatFeedbackMessages;

export function getFeedbackSections(record, exerciseCode) {
  const feedback = record.feedback;
  // Coaching normalization belongs to squat reports; keep other exercises' text intact.
  const messagesForExercise =
    exerciseCode === "SQUAT"
      ? messagesFrom
      : (value) =>
          Array.isArray(value)
            ? value.filter(
                (message) => typeof message === "string" && message.trim(),
              )
            : [];
  const isExpert = (message) =>
    exerciseCode === "SQUAT" && message.startsWith("전문가 비교 ·");
  const grouped = feedbackGroups.map(({ key, title }) => ({
    key,
    title,
    messages: messagesForExercise(feedback?.[key], key !== "tips"),
  }));
  const common = messagesForExercise(record.feedbackMessages, true);
  const expert =
    exerciseCode === "SQUAT"
      ? [
          ...new Set([
            ...messagesFrom(feedback?.expertComparison),
            ...grouped.flatMap(({ messages }) => messages.filter(isExpert)),
            ...common.filter(isExpert),
          ]),
        ]
      : [];
  const sections = grouped
    .map((section) => ({
      ...section,
      messages: section.messages.filter((message) => !isExpert(message)),
    }))
    .filter(({ messages }) => messages.length > 0);
  const displayed = new Set([
    ...sections.flatMap(({ messages }) => messages),
    ...expert,
  ]);
  const general = common.filter((message) => !displayed.has(message));

  if (general.length)
    sections.push({ key: "general", title: "AI 피드백", messages: general });
  if (expert.length)
    sections.push({
      key: "expert-comparison",
      title: "전문가 영상 비교 피드백",
      messages: expert,
    });
  return sections;
}

function isScore(value, max) {
  return (
    Number.isFinite(value) &&
    Number.isFinite(max) &&
    max > 0 &&
    value >= 0 &&
    value <= max
  );
}

export function getReportScores(record, criteria) {
  if ("totalScore" in record) {
    const breakdown = [
      { key: "basicScore", label: "기본 자세 점수", max: 100 },
      { key: "expertScore", label: "전문가 비교 점수", max: 100 },
    ].flatMap((item) => {
      const value = record[item.key];
      return isScore(value, item.max) ? [{ ...item, value }] : [];
    });
    return {
      score: isScore(record.totalScore, 100) ? record.totalScore : null,
      maxScore: 100,
      breakdown,
    };
  }

  const breakdown = criteria.flatMap((item) => {
    const value = record.scores?.[item.key];
    return isScore(value, item.max) ? [{ ...item, value }] : [];
  });
  return {
    score:
      breakdown.length && breakdown.length === criteria.length
        ? breakdown.reduce((sum, { value }) => sum + value, 0)
        : null,
    maxScore: breakdown.reduce((sum, { max }) => sum + max, 0),
    breakdown,
  };
}

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Seoul",
});

export function formatAnalysisDate(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? dateFormat.format(timestamp) : null;
}
