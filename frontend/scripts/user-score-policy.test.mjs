import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";
import { withoutDisplayScore } from "../src/services/userFeedback.js";
const vite = await createServer({
  configFile: false,
  oxc: { jsx: { runtime: "automatic" } },
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: "custom",
});
after(() => vite.close());
const { AnalysisHistoryView, MotionDiaryView, DiaryFeedbackView } =
  await vite.ssrLoadModule(
    "/src/components/analysis/AnalysisHistorySection.jsx",
  );
const { MyPageActivityView } = await vite.ssrLoadModule(
  "/src/pages/MyPageActivity.jsx",
);
const { ReportFeedbackSection } = await vite.ssrLoadModule(
  "/src/pages/LiveAnalysisReport.jsx",
);
const item = Object.freeze({
  analysisId: "00000000-0000-4000-8000-000000000011",
  exerciseId: "SQUAT",
  analysisMode: "PRECISION",
  resultKind: "SCORED",
  referenceId: "0b881423-d965-403e-ac58-f351d2567c2d",
  status: "COMPLETED",
  createdAt: "2026-11-20T12:00:00Z",
  finishedAt: "2026-11-20T12:00:20Z",
  score: 83.7797955,
});
const page = (items) => ({ items, page: 0, size: 20, hasMore: false });
const render = (Component, props) =>
  renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(Component, props)),
  );
test("presentation removes only score units and grades, preserving exact physical measurements", () => {
  const measurements = "각도 12.7°, 차이 4.3%, 운동 2회, 관측 7.9초, 시작 지점";
  assert.equal(withoutDisplayScore(measurements), measurements);
  assert.equal(withoutDisplayScore("점수 94.9점"), "");
  assert.equal(withoutDisplayScore("83.7 / 100점"), "");
  assert.equal(withoutDisplayScore("A등급"), "");
  assert.equal(withoutDisplayScore("잘한 점"), "잘한 점");
  assert.equal(withoutDisplayScore(null), "");
});
test("history, MyPage and all Diary tabs hide scores while preserving identity, status and navigation", () => {
  const before = JSON.stringify(item);
  const data = page([item]);
  const views = [
    [AnalysisHistoryView, { data }],
    [MyPageActivityView, { analysis: { data }, purchases: { data: [] } }],
    ...["analysis", "growth", "comparison"].map((tab) => [
      MotionDiaryView,
      { data, exercise: "ALL", tab },
    ]),
  ];
  for (const [Component, props] of views) {
    const html = render(Component, props);
    assert.doesNotMatch(
      html,
      /\d+(?:\.\d+)?점|평균 점수|최고 점수|점수 변화|등급|<progress|<svg/,
    );
    assert.match(html, /스쿼트/);
    assert.ok(html.includes("/report?analysisId=" + item.analysisId));
    if (Component !== MyPageActivityView)
      assert.ok(html.includes("/compare?referenceId=" + item.referenceId));
  }
  assert.equal(JSON.stringify(item), before);
  assert.equal(item.score, 83.7797955);
});
test("legacy common and missing-reference records keep reports without gaining replay access", () => {
  for (const record of [
    { ...item, analysisMode: "COMMON_COMPARISON", score: 72 },
    { ...item, referenceId: null },
  ]) {
    const html = render(AnalysisHistoryView, { data: page([record]) });
    assert.ok(html.includes("/report?analysisId=" + item.analysisId));
    assert.doesNotMatch(html, /href="\/compare\?|\d+점/);
  }
});
test("existing common feedback loses numeric scores without inventing assessments or losing measurements", () => {
  const feedback = [
    "유사도 72점",
    "각도 차이 12.7°, 시간 차이 4.3%, 2회",
    "제공된 피드백",
  ];
  const result = { ...item, analysisMode: "COMMON_COMPARISON", feedback };
  const original = structuredClone(result);
  const html = render(ReportFeedbackSection, { result });
  assert.doesNotMatch(html, /72점|등급|<progress/);
  assert.match(html, /12.7°/);
  assert.match(html, /4.3%/);
  assert.match(html, /2회/);
  assert.match(html, /제공된 피드백/);
  assert.deepEqual(result, original);
  const diary = render(DiaryFeedbackView, {
    record: item,
    state: { feedback },
  });
  assert.doesNotMatch(diary, /72점/);
  assert.match(diary, /12.7°/);
});
