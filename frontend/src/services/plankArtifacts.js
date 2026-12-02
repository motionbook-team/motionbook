const keys = new Set([
  "SETS",
  "REFERENCE_DEFINITIONS",
  "EVENT_CANDIDATES",
  "SUPPORT_TIMELINE",
  "FEATURE_TIMELINE",
  "ANNOTATED_VIDEO",
  "FEATURE_TIMESERIES",
]);
export const availablePlankArtifacts = (artifacts) => [
  ...new Map(
    (Array.isArray(artifacts) ? artifacts : [])
      .filter((item) => keys.has(item?.key))
      .map((item) => [item.key, item]),
  ).values(),
];

export async function fetchPlankArtifact(analysisId, key, { signal } = {}) {
  if (!keys.has(key)) throw new Error("지원하지 않는 분석 근거입니다.");
  const base = import.meta.env.VITE_API_BASE_URL || "/api";
  const response = await fetch(
    `${base}/analyses/${encodeURIComponent(analysisId)}/artifacts/${encodeURIComponent(key)}`,
    { signal, credentials: "same-origin" },
  );
  if (!response.ok)
    throw new Error("분석 근거를 내려받지 못했습니다. 다시 시도해 주세요.");
  return response.blob();
}
