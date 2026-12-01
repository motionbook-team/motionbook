// Presentation boundary for the supplied internal v1 handoff, not a public API contract.
const own = (value, key) =>
  Object.prototype.hasOwnProperty.call(value ?? {}, key);
const object = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value : []);

export const plankLabels = Object.freeze({
  COMPLETED: "분석 완료",
  NOT_COMPARABLE: "관측 부족 · 비교 불가",
  FAILED: "분석 실패",
  SUPPORTED_SET_CANDIDATES: "지지 자세 후보 관측",
  NO_PERSON_OBSERVED: "사람을 관측하지 못했습니다",
  SUPPORT_CANDIDATE: "지지 자세 후보",
  ONSET_UNCERTAIN: "시작 시점 확인 보류",
  LEFT_CENSORED_CLIP:
    "영상 시작 부분부터 자세가 보여 시작 시점을 확인하기 어려움",
  CONTINUITY_UNCERTAIN: "연속성 확인 보류",
  OBSERVATION_UNCERTAIN: "관측 불확실",
  FEATURES_PARTLY_WITHHELD: "일부 특징의 판단이 보류되었습니다",
  POSSIBLE_SAME_SET: "이전 후보와 같은 세트일 가능성이 있습니다",
  RECOVERY_OR_BOUNDARY_UNCERTAIN: "재진입 또는 관측 경계 확인 보류",
  REFERENCE_UNAVAILABLE: "사용 가능한 기준이 없습니다",
  RIGHT_CENSORED_CLIP: "영상이 끝나 종료 확인 보류",
  RELEASE_CANDIDATE: "지지 해제 후보",
  AVAILABLE: "비교 가능한 관측 있음",
  WITHHELD: "판단 보류",
  PROCESSED: "기준 처리 완료",
  NOT_REQUESTED: "비교 요청 없음",
  AVAILABLE_ON_OBSERVED_CHANNELS: "관측된 채널에서 비교 가능",
  REFERENCE_OBSERVATIONS_INSUFFICIENT: "기준 영상의 관측이 부족합니다",
  REFERENCE_RANGE_UNAVAILABLE_OR_DEGENERATE: "사용 가능한 기준 범위가 없습니다",
  LOW_CONFIDENCE: "관절 좌표 신뢰도 부족",
  INSUFFICIENT_WINDOW: "연속 관측 구간 부족",
  NO_DIRECT_OBSERVATIONS: "직접 관측값 없음",
  OUT_OF_SCOPE: "관측 대상 범위 밖",
  UNOBSERVABLE: "관측 불가",
  UNCERTAIN: "판단 불확실",
  CANDIDATES: "이탈·재진입 후보 관측",
  NO_CANDIDATE_OBSERVED: "가용 범위에서 후보 미관측",
  SMALL_VARIATION: "작은 변동",
  VARIABLE_CANDIDATE: "변동 후보",
  DRIFT_CANDIDATE: "서서히 변하는 후보",
  SUDDEN_CHANGE_CANDIDATE: "급변 후보",
  fixed: "고정 기하 기준",
  initial: "개인 초기 기준",
  expert: "전문가 영상의 경험적 기준",
  continuity: "지속성",
  alignment: "정렬",
  stability: "안정성",
  recovery: "회복",
  IN_RANGE: "범위 안",
  OUT_ABOVE: "범위 위",
  OUT_BELOW: "범위 아래",
});

export function plankLabel(code) {
  if (code === null) return "확인되지 않음";
  if (code === undefined) return "정보 미제공";
  return own(plankLabels, code)
    ? plankLabels[code]
    : "해석되지 않은 상태 · 상세 확인 필요";
}

// Do not coerce null/undefined/strings into measurements, especially Number(null).
export function plankMeasurement(source, key, unit = "초") {
  if (!own(source, key)) return "정보 미제공";
  const value = source[key];
  if (value === null) return "관측값 없음";
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0)
    return "확인할 수 없는 값";
  return `${value.toLocaleString(
    "ko-KR",
    unit === "초"
      ? {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
          roundingMode: "trunc",
        }
      : { maximumFractionDigits: 20 },
  )}${unit}`;
}

// Only human-readable text is allowed through this presentation boundary.
// IDs, paths, arbitrary selectors, artifact URLs, credentials and provenance are never rendered.
export function plankSafeText(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  if (
    /(?:[a-z]:[\\/]|\\\\|\/(?:home|Users|tmp|var|workspace|uploads)\/|https?:\/\/|bearer\s|x-plank-internal-key|api[_ -]?key|secret|password|token\s*[:=])/i.test(
      value,
    )
  )
    return null;
  return value;
}

export function plankEvidence(evidence) {
  if (!object(evidence)) return null;
  const artifacts = {
    SETS: "세트 후보 자료",
    SUPPORT_TIMELINE: "지지 관측 자료",
    FEATURE_TIMELINE: "특징 관측 자료",
    REFERENCE_DEFINITIONS: "기준 정의 자료",
    EVENT_CANDIDATES: "사건 후보 자료",
  };
  const name = own(artifacts, evidence.artifactKey)
    ? artifacts[evidence.artifactKey]
    : null;
  if (!name) return null;
  const selector = evidence.selector;
  const details = [];
  for (const [key, label] of [
    ["set_id", "후보"],
    ["frame", "프레임"],
    ["startFrame", "시작 프레임"],
  ]) {
    if (Number.isInteger(selector?.[key]) && selector[key] >= 0)
      details.push(`${label} ${selector[key]}`);
  }
  return [name, ...details].join(" · ");
}

export function adaptPlankReport(result, status) {
  if (
    !object(result) ||
    result.exerciseId !== "PLANK" ||
    result.analysisMode !== "PRECISION" ||
    result.resultKind !== "OBSERVATION"
  ) {
    return {
      valid: false,
      message: "독립 PLANK 관측형 결과를 확인할 수 없습니다.",
    };
  }
  if (result.resultSchemaVersion !== 1)
    return {
      valid: false,
      message:
        "지원하지 않는 결과 스키마 버전입니다. 호환 보고서가 필요합니다.",
    };
  if (!own(result, "score") || result.score !== null)
    return {
      valid: false,
      message: "관측형 결과는 명시적인 null 점수가 필요합니다.",
    };
  if (!["COMPLETED", "NOT_COMPARABLE", "FAILED"].includes(status))
    return { valid: false, message: "분석 종료 상태를 확인할 수 없습니다." };
  const details = object(result.plankDetails) ? result.plankDetails : null;
  if (status !== "FAILED" && !details)
    return { valid: false, message: "관측 상세 결과가 제공되지 않았습니다." };
  const sets = list(details?.sets)
    .filter(object)
    .map((set) => ({
      id: Number.isInteger(set.setId) && set.setId > 0 ? set.setId : null,
      continuity: object(set.continuity) ? set.continuity : {},
      observation: object(set.observation) ? set.observation : {},
      alignment: object(set.alignment) ? set.alignment : {},
      stability: object(set.stability) ? set.stability : {},
      recovery: object(set.recovery) ? set.recovery : {},
      holds: list(set.holds).filter(object),
    }));
  const evidence = list(details?.feedbackEvidence).filter(object);
  const feedback = [
    ...new Set([
      ...list(result.feedback),
      ...evidence.map((item) => item.text),
    ]),
  ]
    .map((text) => ({
      text: plankSafeText(text),
      evidence: evidence
        .filter((item) => item.text === text)
        .flatMap((item) => list(item.evidence))
        .map(plankEvidence)
        .filter(Boolean),
    }))
    .filter((item) => item.text);
  return {
    valid: true,
    status,
    details,
    sets,
    feedback,
    reference: object(details?.referenceComparison)
      ? details.referenceComparison
      : {},
    holds: list(details?.mandatoryHolds).filter(object),
  };
}
