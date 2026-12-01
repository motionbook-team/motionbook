import { analysisApi } from "./analyses.js";

export {
  isPlankObservation,
  hasAnalysisScore,
  canOpenAnalysisReport,
} from "./analysisResultKinds.js";

const modes = new Set(["COMMON_COMPARISON", "PRECISION"]);
const statuses = new Set([
  "QUEUED",
  "EXTRACTING",
  "COMPARING",
  "COMPLETED",
  "FAILED",
  "NOT_COMPARABLE",
]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const date = (value) =>
  typeof value === "string" && Number.isFinite(Date.parse(value));

export async function fetchAnalysisHistory(
  page = 0,
  size = 20,
  { signal } = {},
) {
  const response = await analysisApi.mine({ page, size, signal });
  if (
    !response ||
    !Array.isArray(response.items) ||
    response.page !== page ||
    response.size !== size ||
    typeof response.hasMore !== "boolean" ||
    response.items.length > size ||
    !response.items.every(
      (item) =>
        item &&
        uuid.test(item.analysisId) &&
        modes.has(item.analysisMode) &&
        statuses.has(item.status) &&
        (item.exerciseId === null || typeof item.exerciseId === "string") &&
        date(item.createdAt) &&
        (item.finishedAt === null || date(item.finishedAt)) &&
        (item.score === null ||
          (Number.isFinite(item.score) &&
            item.score >= 0 &&
            item.score <= 100)),
    )
  ) {
    throw new Error("운동 분석 기록 응답을 확인할 수 없습니다.");
  }
  return response;
}
