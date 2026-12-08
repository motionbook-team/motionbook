import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";
import { getRepeatAnalysisPath } from "../src/services/repeatAnalysis.js";

const vite = await createServer({
  configFile: false,
  oxc: { jsx: { runtime: "automatic" } },
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: "custom",
});
after(() => vite.close());
const { default: RepeatAnalysisLink } = await vite.ssrLoadModule(
  "/src/components/analysis/RepeatAnalysisLink.jsx",
);
const { AnalysisHistoryView, MotionDiaryView, DiaryFeedbackView } =
  await vite.ssrLoadModule(
    "/src/components/analysis/AnalysisHistorySection.jsx",
  );
const { validateReportResult } = await vite.ssrLoadModule(
  "/src/services/analysisReport.js",
);
const { fetchAnalysisHistory } = await vite.ssrLoadModule(
  "/src/services/analysisHistory.js",
);
const { analysisApi, precisionAnalysisApi } = await vite.ssrLoadModule(
  "/src/services/analyses.js",
);
const { getComparisonSetup } = await vite.ssrLoadModule(
  "/src/pages/ComparePage.jsx",
);
const referenceId = "0b881423-d965-403e-ac58-f351d2567c2d";
const item = {
  analysisId: "00000000-0000-4000-8000-000000000001",
  referenceId,
  exerciseId: "SQUAT",
  analysisMode: "PRECISION",
  status: "COMPLETED",
  score: 81,
  feedback: ["실제 분석 피드백"],
  createdAt: "2026-12-03T01:00:00Z",
  finishedAt: "2026-12-03T01:01:00Z",
};
const render = (Component, props) =>
  renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(Component, props)),
  );
const label = "같은 기준 영상으로 다시 분석";
const data = (items) => ({ items, page: 0, size: 20, hasMore: false });

for (const [exerciseId, analysisMode] of [
  ["SQUAT", "PRECISION"],
  ["PLANK", "PRECISION"],
  ["PLANK", "COMMON_COMPARISON"],
  ["PUSHUP", "COMMON_COMPARISON"],
]) {
  test(`same reference and mode, fresh upload: ${exerciseId}/${analysisMode}`, () => {
    const record = {
      ...item,
      exerciseId,
      analysisMode,
      userVideoPath: "private.mp4",
    };
    const before = structuredClone(record);
    const path = getRepeatAnalysisPath(record);
    const url = new URL(path, "http://local.invalid");
    assert.equal(url.pathname, "/compare");
    assert.deepEqual(
      [...url.searchParams],
      [
        ["referenceId", referenceId],
        ["mode", analysisMode],
      ],
    );
    assert.equal(url.searchParams.has("analysisId"), false);
    assert.equal(url.searchParams.has("userVideoPath"), false);
    assert.deepEqual(record, before);
    assert.match(
      render(RepeatAnalysisLink, { analysis: record }),
      new RegExp(label),
    );
    const setup = getComparisonSetup(
      {
        referenceId,
        loading: false,
        reference: {
          referenceId,
          exerciseId,
          processingStatus: "READY",
          hidden: false,
        },
        access: true,
      },
      referenceId,
      analysisMode,
    );
    assert.equal(setup.usable, true);
    assert.equal(
      setup.api,
      analysisMode === "PRECISION" ? precisionAnalysisApi : analysisApi,
    );
  });
}

for (const reference of [
  undefined,
  null,
  "",
  "not-a-uuid",
  123,
  { id: referenceId },
]) {
  test(`missing or invalid reference hides link: ${JSON.stringify(reference)}`, () => {
    const analysis = { ...item, referenceId: reference };
    assert.equal(getRepeatAnalysisPath(analysis), null);
    assert.equal(render(RepeatAnalysisLink, { analysis }), "");
  });
}

test("old squat common comparisons and unsupported modes never change analysis method", () => {
  for (const patch of [
    { analysisMode: "COMMON_COMPARISON" },
    { analysisMode: "MODEL_INFERENCE" },
    { analysisMode: "UNKNOWN" },
    { analysisMode: "PRECISION", exerciseId: "PUSHUP" },
  ]) {
    assert.equal(getRepeatAnalysisPath({ ...item, ...patch }), null);
  }
  assert.equal(getRepeatAnalysisPath(null), null);
  const unclassifiedCommon = {
    ...item,
    exerciseId: null,
    analysisMode: "COMMON_COMPARISON",
  };
  assert.equal(
    getRepeatAnalysisPath(unclassifiedCommon),
    "/compare?referenceId=" + referenceId + "&mode=COMMON_COMPARISON",
  );
  assert.equal(
    getRepeatAnalysisPath({ ...unclassifiedCommon, analysisMode: "PRECISION" }),
    null,
  );
});

test("pending and failed history records do not offer a repeat", () => {
  for (const status of [
    "QUEUED",
    "EXTRACTING",
    "COMPARING",
    "FAILED",
    "NOT_COMPARABLE",
    null,
  ]) {
    const record = { ...item, status };
    assert.equal(getRepeatAnalysisPath(record), null);
    assert.doesNotMatch(
      render(AnalysisHistoryView, { data: data([record]) }),
      new RegExp(label),
    );
  }
});

test("completed result response can omit status without requiring a new status API call", () => {
  const { status, ...result } = item;
  assert.ok(validateReportResult(result, item.analysisId));
  assert.ok(getRepeatAnalysisPath(result));
  delete result.referenceId;
  assert.ok(validateReportResult(result, item.analysisId));
  assert.equal(getRepeatAnalysisPath(result), null);
});

test("PLANK observation including NOT_COMPARABLE keeps null score and repeat access", () => {
  for (const status of ["COMPLETED", "NOT_COMPARABLE"]) {
    const record = {
      ...item,
      exerciseId: "PLANK",
      resultKind: "OBSERVATION",
      score: null,
      status,
    };
    const html = render(AnalysisHistoryView, { data: data([record]) });
    assert.match(html, new RegExp(label));
    assert.match(html, /관측형 분석/);
    assert.doesNotMatch(html, /점수|\d+점/);
    assert.match(html, /결과 보기/);
    assert.doesNotMatch(html, /0점/);
    assert.equal(record.score, null);
  }
});

test("Motion Diary list, growth and recent feedback reuse the same safe link", () => {
  for (const tab of ["analysis", "growth", "comparison"]) {
    const html = render(MotionDiaryView, {
      data: data([item]),
      exercise: "ALL",
      tab,
    });
    assert.match(html, /결과/);
    if (tab !== "comparison") assert.match(html, new RegExp(label));
  }
  const feedback = render(DiaryFeedbackView, {
    record: item,
    state: { feedback: item.feedback },
  });
  assert.match(feedback, new RegExp(label));
  assert.match(feedback, /실제 분석 피드백/);
  const legacy = { ...item, analysisMode: "COMMON_COMPARISON" };
  const html = render(MotionDiaryView, {
    data: data([legacy]),
    exercise: "ALL",
    tab: "analysis",
  });
  assert.match(html, /결과 보기/);
  assert.doesNotMatch(html, new RegExp(label));
});

test("history API preserves optional referenceId and accepts old responses without it", async (t) => {
  const original = analysisApi.mine;
  t.after(() => {
    analysisApi.mine = original;
  });
  for (const record of [
    item,
    { ...item, referenceId: null },
    (() => {
      const { referenceId, ...old } = item;
      return old;
    })(),
  ]) {
    const response = data([record]);
    analysisApi.mine = async () => response;
    const loaded = await fetchAnalysisHistory();
    assert.equal(loaded, response);
    assert.equal(loaded.items[0].referenceId, record.referenceId);
  }
});

test("existing access, hidden and not-ready checks still apply after following the link", () => {
  for (const patch of [
    { access: false },
    { reference: { ...item, processingStatus: "PROCESSING" } },
    { reference: { ...item, processingStatus: "READY", hidden: true } },
  ]) {
    const state = {
      referenceId,
      loading: false,
      reference: { ...item, processingStatus: "READY", hidden: false },
      access: true,
      ...patch,
    };
    assert.equal(
      getComparisonSetup(state, referenceId, "PRECISION").usable,
      false,
    );
  }
});
