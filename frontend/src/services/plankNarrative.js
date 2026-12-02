import { isPlankObservation } from "./analysisResultKinds.js";
import { plankMeasurement, plankSafeText } from "./plankReportAdapter.js";

// Handoff-only boundary. No endpoint or mock fallback is registered in production.
export const narrativeStatusText = {
  PENDING: "추가 설명을 준비하고 있어요. 먼저 아래 결과를 봐 주세요.",
  ABSENT: "이번 운동에는 추가 설명이 없어요.",
  FAILED: "추가 설명을 가져오지 못했어요. 아래 운동 결과는 계속 볼 수 있어요.",
  NETWORK_ERROR: "추가 설명을 불러오지 못했어요. 잠시 뒤 다시 확인해 주세요.",
  MISMATCH: "같은 운동의 설명인지 확인하지 못했어요. 다시 불러와 주세요.",
  RESPONSE_ONLY:
    "자세한 영상 자료가 없어 저장된 결과에 있는 내용만 보여드려요.",
};

export const narrativeSchema = "motionbook.plank.performance-narrative.v1";
export const narrativeAxes = [
  "continuity",
  "alignment",
  "stability",
  "recovery",
];
const list = (value) => (Array.isArray(value) ? value : []);
const object = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const digest = (value) =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const itemId = (value) =>
  typeof value === "string" && /^ex-[a-zA-Z0-9-]+$/.test(value);

export function narrativeText(value) {
  const text = plankSafeText(value);
  return (
    text?.replace(
      /(?<![\d.,+-])(\d[\d,]*(?:\.\d+)?)(?:([~∼–—-])(\d[\d,]*(?:\.\d+)?))?초/g,
      (_, start, separator, end) => {
        const seconds = (raw) =>
          plankMeasurement({ value: Number(raw.replaceAll(",", "")) }, "value");
        return separator
          ? `${seconds(start).slice(0, -1)}${separator}${seconds(end)}`
          : seconds(start);
      },
    ) ?? null
  );
}

export function narrativeIdentityMatches(a, b) {
  return (
    [
      "analysisId",
      "algorithmVersion",
      "resultSha256",
      "schema",
      "status",
    ].every((key) => a?.[key] === b?.[key]) &&
    digest(a?.resultSha256) &&
    a.schema === narrativeSchema
  );
}

export function validateNarrativeSummary(data, result) {
  if (!isPlankObservation(result) || result.score !== null || !object(data))
    return false;
  if (
    data.analysisId !== result.analysisId ||
    data.algorithmVersion !== result.algorithmVersion
  )
    return false;
  if (
    !["READY", "RESPONSE_ONLY"].includes(data.status) ||
    data.schema !== narrativeSchema ||
    !digest(data.resultSha256)
  )
    return false;
  if (result.resultSha256 && result.resultSha256 !== data.resultSha256)
    return false;
  if (
    !object(data.summary) ||
    !object(data.summary.axisPlacements) ||
    !Array.isArray(data.items)
  )
    return false;
  const items = new Map();
  for (const item of data.items) {
    if (!itemId(item?.id) || items.has(item.id)) return false;
    items.set(item.id, item);
  }
  for (const axis of narrativeAxes) {
    const placements = data.summary.axisPlacements[axis];
    if (!Array.isArray(placements)) return false;
    for (const placement of placements) {
      if (
        !["DISPLAY", "REFERENCE"].includes(placement.mode) ||
        !items.has(placement.itemId)
      )
        return false;
      const presentation =
        data.summary.presentationByItemId?.[placement.itemId];
      if (
        presentation?.presentationFromExplanationId &&
        !items.has(presentation.presentationFromExplanationId)
      )
        return false;
    }
  }
  return list(data.summary.uncertaintyExplanationIds)
    .concat(list(data.userView?.importantUncertaintyIds))
    .every((id) => items.has(id));
}

export function validateNarrativeDetail(data, summary) {
  if (!narrativeIdentityMatches(data, summary) || !object(data.detail))
    return false;
  if (
    data.evidenceLink?.status !== summary.evidenceLink?.status ||
    data.evidenceLink?.reason !== summary.evidenceLink?.reason
  )
    return false;
  const identity = data.detail.sourceIdentity;
  if (
    identity?.analysisId !== summary.analysisId ||
    identity?.algorithmVersion !== summary.algorithmVersion ||
    identity?.score !== null
  )
    return false;
  if (
    !Array.isArray(data.detail.explanations) ||
    !object(data.detail.evidence) ||
    !Array.isArray(data.detail.preservedHolds)
  )
    return false;
  const ids = new Set();
  for (const item of data.detail.explanations) {
    if (!itemId(item?.id) || ids.has(item.id)) return false;
    ids.add(item.id);
    if (
      !list(item.evidenceIds).every((id) =>
        Object.hasOwn(data.detail.evidence, id),
      )
    )
      return false;
  }
  return (
    summary.items.every((item) => ids.has(item.id)) &&
    list(data.detail.preservedHolds).every(
      (hold) =>
        object(hold.original) &&
        Object.hasOwn(data.detail.evidence, hold.evidenceId),
    )
  );
}

export function buildNarrativeModel(data) {
  const items = new Map(data.items.map((item) => [item.id, item]));
  const textFor = (id) => {
    const p = data.summary.presentationByItemId?.[id];
    return narrativeText(
      p?.ko ??
        items.get(p?.presentationFromExplanationId ?? id)?.presentation?.ko,
    );
  };
  const groups = [],
    byId = new Map(),
    byText = new Map();
  function add(id, axis) {
    if (byId.has(id)) return byId.get(id);
    const item = items.get(id),
      text = textFor(id);
    if (!text) return null;
    // Keep different comparison bases distinct, even if the wording is identical.
    const key = JSON.stringify([
      text,
      item.type,
      list(item.referenceBases).slice().sort(),
    ]);
    let group = byText.get(key);
    if (!group) {
      group = { id, ids: [], text, axis, item };
      groups.push(group);
      byText.set(key, group);
    }
    group.ids.push(id);
    byId.set(id, group);
    return group;
  }
  for (const axis of narrativeAxes)
    for (const p of data.summary.axisPlacements[axis]) {
      if (p.mode === "DISPLAY") add(p.itemId, axis);
    }
  const uncertainIds = [
    ...new Set([
      ...list(data.summary.uncertaintyExplanationIds),
      ...list(data.userView?.importantUncertaintyIds),
    ]),
  ];
  for (const id of uncertainIds) add(id, "uncertainty");
  // A reference without a DISPLAY still gets one real target, never invented prose.
  for (const axis of narrativeAxes)
    for (const p of data.summary.axisPlacements[axis])
      add(p.itemId, "additional");
  const axes = Object.fromEntries(
    narrativeAxes.map((axis) => [
      axis,
      {
        groups: groups.filter((g) => g.axis === axis),
        references: [
          ...new Set(
            data.summary.axisPlacements[axis]
              .map((p) => byId.get(p.itemId))
              .filter((g) => g && g.axis !== axis),
          ),
        ],
      },
    ]),
  );
  const indexes = [
    ...new Set(
      Object.values(data.summary.feedbackCheckIndexesByCategory ?? {}).flat(),
    ),
  ];
  const checks = [],
    seenChecks = new Set();
  for (const index of indexes) {
    if (!Number.isInteger(index) || index < 0) continue;
    const check = data.nextAttemptChecks?.[index],
      text = narrativeText(check?.presentation?.ko);
    if (!text || seenChecks.has(text)) continue;
    seenChecks.add(text);
    checks.push({
      ...check,
      text,
      indexes: indexes.filter(
        (i) =>
          narrativeText(data.nextAttemptChecks?.[i]?.presentation?.ko) === text,
      ),
    });
  }
  return {
    data,
    groups,
    byId,
    axes,
    checks,
    overview: narrativeText(data.summary.overview?.ko),
    reference: narrativeText(data.userView?.referenceContext?.presentation?.ko),
    additional: groups.filter((g) =>
      ["uncertainty", "additional"].includes(g.axis),
    ),
    uncertainGroups: [
      ...new Set(uncertainIds.map((id) => byId.get(id)).filter(Boolean)),
    ],
  };
}

export async function readNarrative(source, view, context, summary, signal) {
  if (
    !source ||
    !context.memberId ||
    !isPlankObservation(context.result) ||
    context.result.resultSchemaVersion !== 1 ||
    (context.status !== undefined &&
      !["COMPLETED", "NOT_COMPARABLE"].includes(context.status)) ||
    context.result.score !== null
  )
    return { status: "ABSENT" };
  const data = await source.read({
    view,
    analysisId: context.result.analysisId,
    memberId: context.memberId,
    signal,
  });
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (["PENDING", "ABSENT", "FAILED"].includes(data?.status))
    return { status: data.status };
  const valid =
    view === "summary"
      ? validateNarrativeSummary(data, context.result)
      : validateNarrativeDetail(data, summary);
  return valid ? data : { status: "MISMATCH" };
}

// One immutable owner/analysis context per store. Aborted/stale requests cannot publish.
export function createNarrativeSession({ result, status, memberId, source }) {
  const context = { result, status, memberId };
  const enabled = Boolean(
    source &&
    memberId &&
    isPlankObservation(result) &&
    result.resultSchemaVersion === 1 &&
    result.score === null &&
    (status === undefined || ["COMPLETED", "NOT_COMPARABLE"].includes(status)),
  );
  let state = {
    summary: enabled ? { status: "PENDING" } : null,
    detail: null,
    notice: null,
  };
  let summaryRequest, detailRequest;
  const listeners = new Set();
  function publish(next) {
    state = next;
    for (const listener of listeners) listener();
  }
  async function refresh(notice = null) {
    summaryRequest?.abort();
    detailRequest?.abort();
    if (!enabled) return;
    const controller = new AbortController();
    summaryRequest = controller;
    publish({
      summary: { status: "PENDING" },
      detail: null,
      notice: notice === "MISMATCH" ? { status: notice } : null,
    });
    try {
      const summary = await readNarrative(
        source,
        "summary",
        context,
        null,
        controller.signal,
      );
      if (!controller.signal.aborted)
        publish({ summary, detail: null, notice: state.notice });
    } catch {
      if (!controller.signal.aborted)
        publish({
          summary: { status: "NETWORK_ERROR" },
          detail: null,
          notice: state.notice,
        });
    }
  }
  async function loadDetail() {
    const summary = state.summary;
    if (!enabled || !["READY", "RESPONSE_ONLY"].includes(summary?.status))
      return;
    detailRequest?.abort();
    const controller = new AbortController();
    detailRequest = controller;
    publish({ ...state, detail: { status: "PENDING" } });
    try {
      const detail = await readNarrative(
        source,
        "detail",
        context,
        summary,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (detail.status === "MISMATCH") {
        await refresh("MISMATCH");
        return;
      }
      publish({ ...state, detail });
    } catch {
      if (!controller.signal.aborted)
        publish({ ...state, detail: { status: "NETWORK_ERROR" } });
    }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start: () => refresh(),
    refresh: () => refresh(),
    loadDetail,
    dispose() {
      summaryRequest?.abort();
      detailRequest?.abort();
    },
  };
}
