import { plankMeasurement } from "./plankReportAdapter.js";

const list = (v) => (Array.isArray(v) ? v : []);
const number = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const positive = (v) => number(v) && v > 0;
const bases = {
  fixed: "기본 플랭크 자세 기준",
  initial: "처음 운동을 시작했을 때의 자세",
  expert: "전문가의 자세",
};

// Display-only deduplication; source cards and their evidence remain unchanged.
export function plankNoticeParagraphs(paragraphs) {
  const seen = new Set();
  return paragraphs
    .map((sentences) =>
      sentences
        .filter(Boolean)
        .flatMap((sentence) => {
          const text = sentence.trim().replace(/[.!?]+$/, "");
          if (!text || seen.has(text)) return [];
          seen.add(text);
          return [`${text}.`];
        })
        .join(" "),
    )
    .filter(Boolean);
}
const holdGroups = [
  [
    ["ONSET_UNCERTAIN", "LEFT_CENSORED_CLIP"],
    "운동을 언제 시작했는지 정확히 알기 어려워요.",
  ],
  [["RIGHT_CENSORED_CLIP"], "영상이 끝나 운동을 언제 마쳤는지 알기 어려워요."],
  [
    ["CONTINUITY_UNCERTAIN"],
    "중간에 자세를 계속 유지했는지 알기 어려운 부분이 있어요.",
  ],
  [
    ["POSSIBLE_SAME_SET"],
    "나뉘어 보이는 부분이 한 번의 운동일 수 있어 시간을 더하지 않았어요.",
  ],
  [
    ["RECOVERY_OR_BOUNDARY_UNCERTAIN"],
    "기준 범위로 돌아왔는지, 돌아온 뒤 유지됐는지 충분히 확인하지 못한 구간이 있어요.",
  ],
  [
    ["NO_PERSON_OBSERVED", "NO_DETECTION"],
    "영상에서 사람의 몸을 충분히 확인하지 못했어요.",
  ],
  [
    ["REFERENCE_OBSERVATIONS_INSUFFICIENT"],
    "전문가 영상에서 비교에 쓸 자세를 충분히 확인하지 못했어요.",
  ],
  [
    ["NO_COMPARABLE_USER_REFERENCE_CHANNELS"],
    "내 모습과 전문가의 모습을 함께 비교할 내용이 부족했어요.",
  ],
  [["REFERENCE_UNAVAILABLE"], "비교할 전문가 자세를 확인하지 못했어요."],
  [
    ["FORESHORTENED_OR_NON_LATERAL"],
    "촬영 방향 때문에 확인하기 어려운 내용이 있어요.",
  ],
  [
    [
      "OBSERVATION_UNCERTAIN",
      "FEATURES_PARTLY_WITHHELD",
      "LOW_CONFIDENCE",
      "IDENTITY_WITHHELD",
      "HELD_DEPENDENCY",
      "INSUFFICIENT_WINDOW",
      "INITIAL_TRACK_NOT_STABLE",
      "SUPPORT_GEOMETRY_INCONCLUSIVE",
      "NON_BASIC_OR_LEG_ASYMMETRY",
    ],
    "몸의 일부 모습은 영상만으로 정확히 알 수 없어요.",
  ],
];

function comparison(data) {
  if (data?.status !== "AVAILABLE")
    return "영상만으로는 정확히 비교하기 어려워요.";
  const channels = list(data.channels).filter((x) => x?.status === "AVAILABLE");
  const different = channels.some(
    (x) =>
      positive(x.observedCounts?.OUT_ABOVE) ||
      positive(x.observedCounts?.OUT_BELOW),
  );
  const inside = channels.some((x) => positive(x.observedCounts?.IN_RANGE));
  if (different && inside)
    return "비슷하게 보인 부분과 다르게 보인 부분이 함께 있어요.";
  if (different) return "기준과 다르게 보이는 부분이 있어요.";
  if (inside) return "기준과 비슷하게 보이는 부분이 있어요.";
  return "비교할 수 있는 자세의 정보가 충분하지 않아요.";
}

function recovery(data) {
  if (data?.status !== "CANDIDATES")
    return "영상만으로는 돌아온 모습을 확인하기 어려워요.";
  const c = data.counts ?? {};
  if (positive(c.confirmedByResearchRule))
    return "기준 자세 범위로 돌아와 잠시 유지한 것으로 보이는 부분이 있어요.";
  if (positive(c.reentryUnconfirmed))
    return "기준 자세 범위로 돌아온 듯하지만, 그 뒤에도 유지했는지는 알기 어려워요.";
  if (positive(c.noReentryObserved))
    return "기준 자세 범위로 돌아왔는지는 영상에서 확인하지 못했어요.";
  return "돌아온 모습에 대한 정보가 충분하지 않아요.";
}

// Presentation templates use only explicit fields; never rewrite an AI sentence
// into a new diagnosis or interpret image-axis direction as physical movement.
export function buildPlankUserReport(result, status, summary, detail) {
  const sets = list(result.plankDetails?.sets).filter(
    (x) => x && typeof x === "object" && !Array.isArray(x),
  );
  const source = detail?.detail;
  const explanations = list(source?.explanations);
  const ids = list(summary?.items).map((x) => x.id);
  const holdCodes = new Set();
  const add = (x) => {
    if (typeof x?.reason === "string") holdCodes.add(x.reason);
    for (const code of list(x?.hold_reasons)) holdCodes.add(code);
    if (x?.stability === "OBSERVATION_UNCERTAIN") holdCodes.add(x.stability);
    if (x?.trust === "HELD_DEPENDENCY") holdCodes.add(x.trust);
  };
  for (const hold of list(result.plankDetails?.mandatoryHolds)) add(hold);
  for (const set of sets) {
    list(set.holds).forEach(add);
    for (const key of ["startStatus", "endStatus"])
      if (set.continuity?.[key]) holdCodes.add(set.continuity[key]);
  }
  for (const hold of list(source?.preservedHolds)) add(hold.original);
  const covered = new Set(holdGroups.flatMap(([codes]) => codes));
  const uncertainties = holdGroups
    .filter(([codes]) => codes.some((c) => holdCodes.has(c)))
    .map(([, text]) => text);
  const unknownCodes = [...holdCodes].filter((c) => !covered.has(c));
  const importantIds = new Set([
    ...list(summary?.summary?.uncertaintyExplanationIds),
    ...list(summary?.userView?.importantUncertaintyIds),
  ]);
  if (
    list(summary?.items).some(
      (item) =>
        importantIds.has(item.id) &&
        ["PARTIAL", "WITHHELD"].includes(item.availability),
    )
  ) {
    uncertainties.push("몸의 일부 모습은 영상만으로 정확히 알 수 없어요.");
  }
  if (
    (holdCodes.has("ONSET_UNCERTAIN") || holdCodes.has("LEFT_CENSORED_CLIP")) &&
    holdCodes.has("RIGHT_CENSORED_CLIP")
  ) {
    uncertainties.splice(
      0,
      2,
      "운동을 언제 시작하고 마쳤는지 영상만으로는 정확히 알기 어려워요.",
    );
  }
  if (unknownCodes.length)
    uncertainties.push(
      "확실히 설명하기 어려워 결론을 내리지 않은 내용이 있어요.",
    );
  const referenceStatus =
    summary?.userView?.referenceContext?.status ??
    result.plankDetails?.referenceComparison?.comparisonStatus;
  const expertAvailable = sets.some(
    (x) => x.alignment?.expert?.status === "AVAILABLE",
  );
  const reference =
    referenceStatus === "WITHHELD"
      ? "전문가의 자세와는 정확히 비교하기 어려웠어요."
      : referenceStatus === "NOT_REQUESTED"
        ? "전문가 영상과는 비교하지 않았어요."
        : expertAvailable
          ? "확인할 수 있는 모습만 전문가의 자세와 비교했어요."
          : null;
  const segments = sets.map((set, i) => ({
    id: Number.isInteger(set.setId) && set.setId > 0 ? set.setId : i + 1,
    seconds: number(set.continuity?.observedSupportSeconds)
      ? plankMeasurement(set.continuity, "observedSupportSeconds")
      : null,
    original: set,
    timing: [
      ["observedStartSeconds", "자세가 처음 보인 때"],
      ["confirmedAtSeconds", "자세가 확인된 때"],
      ["continuityWithheldSeconds", "계속 유지했는지 알기 어려웠던 시간"],
      ["endCandidateSeconds", "자세를 푼 것처럼 보인 때 (종료 확정 아님)"],
    ].flatMap(([key, label]) =>
      number(set.continuity?.[key])
        ? [{ label, value: plankMeasurement(set.continuity, key) }]
        : [],
    ),
  }));
  const comparisons = sets.flatMap((set, i) =>
    Object.entries(bases).map(([basis, label]) => ({
      setId: Number.isInteger(set.setId) && set.setId > 0 ? set.setId : i + 1,
      basis,
      label,
      text:
        basis === "expert" && referenceStatus === "NOT_REQUESTED"
          ? "전문가 영상과는 비교하지 않았어요."
          : comparison(set.alignment?.[basis]),
      recovery:
        basis === "expert" && referenceStatus === "NOT_REQUESTED"
          ? "전문가의 자세를 기준으로 살펴보지는 않았어요."
          : recovery(set.recovery?.[basis]),
    })),
  );
  const hasVariation = sets.some((s) =>
    ["SUDDEN_CHANGE_CANDIDATE", "VARIABLE_CANDIDATE", "DRIFT_CANDIDATE"].some(
      (k) => positive(s.stability?.featureSampleCounts?.[k]),
    ),
  );
  const hasSmall = sets.some((s) =>
    positive(s.stability?.featureSampleCounts?.SMALL_VARIATION),
  );
  const preferred =
    comparisons.find(
      (x) =>
        x.basis === "initial" &&
        sets.some(
          (s) =>
            (s.setId === x.setId || !s.setId) &&
            s.alignment?.initial?.status === "AVAILABLE",
        ),
    ) ?? comparisons.find((x) => x.basis === "fixed");
  const completed = status === "COMPLETED";
  const uncertain = "영상만으로는 정확히 알기 어려워요.";
  const cards = [
    {
      key: "continuity",
      title: "자세 유지",
      highlight:
        segments
          .filter((s) => s.seconds)
          .slice(0, 2)
          .map((s) => s.seconds)
          .join(" · ") || "자세가 잘 보이지 않아요",
      sentences: segments.length
        ? [
            "영상에서 플랭크 자세가 확인된 시간이에요.",
            "실제 운동한 전체 시간과는 다를 수 있어요.",
          ]
        : ["플랭크 자세를 충분히 확인할 수 없었어요."],
    },
    {
      key: "alignment",
      title: "몸의 자세",
      highlight: preferred ? preferred.text : "비교할 모습이 부족해요",
      sentences: preferred
        ? [
            `${preferred.label}와 비교한 내용이에요.`,
            "기준과 다르다고 잘못된 자세라는 뜻은 아니에요.",
          ]
        : [uncertain],
    },
    {
      key: "stability",
      title: "자세 흔들림",
      highlight: hasVariation
        ? "자세가 달라 보이는 부분이 있어요"
        : hasSmall
          ? "작게 달라 보이는 부분이 있어요"
          : "흔들림을 확인하기 어려워요",
      sentences:
        hasVariation || hasSmall
          ? [
              "화면에서 보이는 모습의 변화를 살펴봤어요.",
              "이것만으로 몸이 얼마나 흔들렸는지나 그 이유를 알 수는 없어요.",
            ]
          : [uncertain],
    },
    {
      key: "recovery",
      title: "자세 되돌리기",
      highlight: preferred
        ? preferred.recovery
        : "되돌아온 모습을 알기 어려워요",
      sentences: preferred
        ? [
            `${preferred.label}를 기준으로 살펴봤어요.`,
            "기준마다 결과가 다를 수 있어요.",
          ]
        : [uncertain],
    },
  ];
  const checks = [];
  const checkGroups = new Map();
  for (const check of list(summary?.nextAttemptChecks)) {
    if (!check || typeof check !== "object") continue;
    const text = {
      CHECK_TRANSITION_ON_VIDEO:
        "중간에 자세를 풀고 쉬었는지 영상을 다시 봐 주세요.",
      CHECK_REENTRY_ON_VIDEO:
        "비슷한 자세로 돌아온 듯한 부분이 있다면, 그 뒤에도 몸통과 다리가 잘 보이는지 확인해 주세요.",
      CHECK_OBSERVABILITY:
        "몸이 가려지거나 화면 밖으로 나간 부분이 있는지 확인해 주세요.",
    }[check.kind];
    if (!text) continue;
    if (!checkGroups.has(text)) {
      const row = { text, explanationIds: [], evidenceIds: [] };
      checks.push(row);
      checkGroups.set(text, row);
    }
    const row = checkGroups.get(text);
    if (check.explanationId) row.explanationIds.push(check.explanationId);
    row.evidenceIds.push(...list(check.evidenceIds));
  }
  if (!summary && sets.length && holdCodes.has("ONSET_UNCERTAIN"))
    checks.push({
      text: "다음 영상에는 운동을 시작하기 전부터 담아 주세요.",
      explanationIds: [],
      evidenceIds: [],
    });
  const displayIds = new Set(
    Object.values(summary?.summary?.axisPlacements ?? {}).flatMap((rows) =>
      list(rows)
        .filter((row) => row.mode === "DISPLAY")
        .map((row) => row.itemId),
    ),
  );
  const seenIds = new Set();
  const displayedExplanations = explanations.filter((x) => {
    if (!displayIds.has(x.id) || seenIds.has(x.id)) return false;
    seenIds.add(x.id);
    return true;
  });
  const changes = displayedExplanations
    .filter(
      (x) =>
        x.type === "SAME_RUN_OBSERVED_SPAN" || x.type === "RECOVERY_EXAMPLE",
    )
    .flatMap((x) => {
      const features = list(x.featureDependencies).map((f) => f?.feature);
      const joints = new Set(
        list(x.featureDependencies).flatMap((f) => list(f?.joints)),
      );
      const body = features.includes("elbow_deg")
        ? "팔꿈치 각도"
        : features.includes("alignment_deg")
          ? "몸통과 다리가 이루는 모양"
          : ["shoulder", "hip", "ankle"].every((joint) => joints.has(joint))
            ? "어깨·골반·발목이 이루는 자세"
            : ["shoulder", "hip", "knee"].every((joint) => joints.has(joint))
              ? "어깨·골반·무릎이 이루는 자세"
              : null;
      if (!body) return [];
      const varying = [
        "VARIABLE_CANDIDATE",
        "DRIFT_CANDIDATE",
        "SUDDEN_CHANGE_CANDIDATE",
      ].includes(x.facts?.stabilityLabel);
      if (
        x.type !== "RECOVERY_EXAMPLE" &&
        !varying &&
        x.facts?.stabilityLabel !== "SMALL_VARIATION"
      )
        return [];
      const time = number(x.timeRange?.startSeconds)
        ? plankMeasurement(x.timeRange, "startSeconds") +
          (number(x.timeRange.endSeconds)
            ? ` ~ ${plankMeasurement(x.timeRange, "endSeconds")}`
            : " 부근")
        : null;
      const basisRows = Object.entries(
        x.facts?.referenceRangeLabels ?? {},
      ).flatMap(([basis, value]) =>
        bases[basis]
          ? [
              {
                basis,
                label: bases[basis],
                text:
                  value === "IN_RANGE"
                    ? "기준 범위 안으로 보였어요."
                    : ["OUT_ABOVE", "OUT_BELOW"].includes(value)
                      ? "기준 범위와 다르게 보였어요."
                      : "영상만으로 정확히 비교하기 어려워요.",
              },
            ]
          : [],
      );
      const subject = `${body}${body.endsWith("각도") || body.endsWith("자세") ? "가" : "이"}`;
      let text = `${subject} ${varying ? "달라진 것처럼" : "조금 달라진 것처럼"} 보여요.`;
      if (x.type === "RECOVERY_EXAMPLE") {
        const facts = x.facts ?? {};
        text = number(facts.reentrySeconds)
          ? number(facts.confirmedSeconds)
            ? `${subject} 기준 범위로 돌아온 뒤 잠시 유지된 것으로 보여요.`
            : `${subject} 기준 범위로 돌아온 듯하지만, 그 뒤에도 유지했는지는 알기 어려워요.`
          : `${subject} 기준 범위로 돌아왔는지는 확인하지 못했어요.`;
      }
      return [
        {
          id: x.id,
          evidenceIds: list(x.evidenceIds),
          text,
          time,
          type: x.type,
          features,
          bases: basisRows,
          referenceLabels: list(x.referenceBases)
            .map((basis) => bases[basis])
            .filter(Boolean),
          facts: x.facts,
          availability: x.availability,
          observationLimit:
            x.type === "RECOVERY_EXAMPLE" &&
            (x.facts?.rightCensored || x.facts?.leftCensoredOrUnknown)
              ? x.facts?.rightCensored && x.facts?.leftCensoredOrUnknown
                ? "이 변화의 전후를 충분히 확인하지 못했어요."
                : x.facts?.rightCensored
                  ? "이 변화 이후의 움직임을 충분히 확인하지 못했어요."
                  : "이 변화가 나타나기 전 모습을 충분히 확인하지 못했어요."
              : null,
        },
      ];
    });
  return {
    completed,
    cards,
    segments,
    comparisons,
    changes,
    checks,
    uncertainties: [...new Set(uncertainties)],
    reference,
    summary:
      completed && segments.length
        ? "영상에서 플랭크 자세가 보이는 부분을 찾았어요."
        : status === "FAILED"
          ? "분석을 마치지 못해 자세를 알려드릴 수 없어요."
          : "영상에서 플랭크 자세를 충분히 확인하기 어려웠어요.",
    responseOnly: summary?.status === "RESPONSE_ONLY",
    source: {
      result,
      summary,
      detail,
      explanationIds: ids,
      evidenceIds: Object.keys(source?.evidence ?? {}),
      displayExplanationIds: [...displayIds],
    },
    consultation: {
      unknownHoldCodes: unknownCodes,
      ambiguousFeatures: [
        ...new Set(
          explanations
            .flatMap((x) => list(x.featureDependencies).map((f) => f?.feature))
            .filter((f) => ["q", "u"].includes(f)),
        ),
      ],
    },
  };
}
