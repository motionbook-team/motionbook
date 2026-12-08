import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false,
  oxc: { jsx: { runtime: "automatic" } },
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: "custom",
});
after(() => vite.close());
const {
  diaryRecords,
  diarySummary,
  fetchDiaryFeedback,
  summarizeDiaryFeedback,
} = await vite.ssrLoadModule("/src/services/motionDiary.js");
const { MotionDiaryView, DiaryFeedbackView } = await vite.ssrLoadModule(
  "/src/components/analysis/AnalysisHistorySection.jsx",
);
const item = {
  analysisId: "00000000-0000-4000-8000-000000000001",
  exerciseId: "SQUAT",
  analysisMode: "PRECISION",
  status: "COMPLETED",
  score: 81.5,
  createdAt: "2026-11-24T12:00:00Z",
  finishedAt: "2026-11-24T12:01:00Z",
};
const older = {
  ...item,
  analysisId: "00000000-0000-4000-8000-000000000002",
  score: 70,
  createdAt: "2026-11-23T12:00:00Z",
};
const render = (Component, props) =>
  renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(Component, props)),
  );
const view = (items, extra = {}) =>
  render(MotionDiaryView, {
    data: { items, page: 0, size: 20, hasMore: true },
    exercise: "ALL",
    ...extra,
  });

test("exercise filtering sorts a copy and excludes pending, failed and missing scores from summaries", () => {
  const records = [
    older,
    { ...item, analysisId: "failed", status: "FAILED", score: 99 },
    { ...item, analysisId: "pending", status: "COMPARING", score: 98 },
    { ...item, analysisId: "none", score: null },
    item,
    { ...item, analysisId: "other", exerciseId: "PUSHUP" },
  ];
  const before = JSON.stringify(records);
  const filtered = diaryRecords(records, "SQUAT");
  assert.equal(filtered.length, 5);
  const summary = diarySummary(filtered);
  assert.equal(summary.latest.analysisId, item.analysisId);
  assert.equal(summary.previous.analysisId, older.analysisId);
  assert.equal(JSON.stringify(records), before);
});

test("same exercise and mode never imply comparable reference videos or scoring criteria", () => {
  for (const prior of [
    older,
    { ...older, exerciseId: "PUSHUP" },
    { ...older, analysisMode: "COMMON_COMPARISON" },
  ]) {
    assert.match(diarySummary([item, prior]).comparisonReason, /동일성/);
    const html = view([item, prior], { tab: "comparison" });
    assert.match(html, /기록별 측정 내용과 피드백/);
    assert.doesNotMatch(html, /점수|점수 변화|등급|<progress/);
    assert.doesNotMatch(html, /<svg|11\.5|상승|하락|평균 점수/);
  }
});

test("growth uses latest records and completed counts without score statistics", () => {
  const html = view([item, older], { tab: "growth" });
  assert.match(html, /최근 운동 기록/);
  assert.match(html, /현재 페이지 기준/);
  assert.match(html, /완료된 분석 · 2건/);
  assert.match(html, /최근 운동 상세 결과/);
  assert.doesNotMatch(html, /점수|평균|최고|등급|<svg|<progress|82점/);
  for (const score of [null, undefined, NaN, Infinity, -1, 101, "80"]) {
    const html = view([{ ...item, score }], { tab: "growth" });
    assert.match(html, /최근 운동 기록/);
    assert.doesNotMatch(html, /점수|NaN|Infinity|0점/);
  }
  assert.match(
    view([], { tab: "growth" }),
    /현재 조회 범위에 운동 기록이 없습니다/,
  );
});

test("filter empty state preserves pagination and API absence is distinct from empty history", () => {
  const html = view([item], { exercise: "PLANK" });
  assert.match(html, /선택한 종목의 기록이 없습니다/);
  assert.match(html, /다른 페이지/);
  assert.doesNotMatch(html, /disabled="">다음/);
  for (const status of [404, 405])
    assert.match(
      render(MotionDiaryView, { error: { status } }),
      /아직 서버에 연결되지/,
    );
});

test("recent feedback uses the existing result API, validates identity and propagates cancellation", async (t) => {
  const signal = new AbortController().signal;
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls++;
    assert.equal(url, "/api/analyses/" + item.analysisId + "/result");
    assert.equal(options.signal, signal);
    assert.equal(options.credentials, "same-origin");
    return Response.json({ ...item, feedback: ["무릎 각도를 확인해 주세요."] });
  });
  assert.deepEqual((await fetchDiaryFeedback(item, { signal })).feedback, [
    "무릎 각도를 확인해 주세요.",
  ]);
  assert.equal(calls, 1);
  for (const payload of [
    { ...item, analysisId: "other", feedback: ["x"] },
    { ...item, analysisMode: "COMMON_COMPARISON", feedback: ["x"] },
    { ...item, exerciseId: "PLANK", feedback: ["x"] },
    { ...item, feedback: [null] },
  ]) {
    t.mock.method(globalThis, "fetch", async () => Response.json(payload));
    await assert.rejects(fetchDiaryFeedback(item), /피드백 응답/);
  }
});

test("feedback loading, error, absent feedback and real text remain distinct with detail links", () => {
  assert.match(render(DiaryFeedbackView, { record: item }), /불러오는 중/);
  assert.match(
    render(DiaryFeedbackView, { record: item, state: { error: true } }),
    /다시 조회/,
  );
  assert.match(
    render(DiaryFeedbackView, { record: item, state: { feedback: [] } }),
    /저장된 피드백이 없습니다/,
  );
  assert.match(render(DiaryFeedbackView, {}), /완료된 분석이 없어/);
  const html = render(DiaryFeedbackView, {
    record: item,
    state: { feedback: ["실제 저장 피드백"] },
  });
  assert.match(html, /실제 저장 피드백/);
  assert.ok(html.includes("/report?analysisId=" + item.analysisId));
});

test("recent feedback keeps improvements first, caps five unique messages, and preserves all saved input", () => {
  const improvements = Array.from(
    { length: 6 },
    (_, i) => `${i + 1}회차 · 개선 원문 ${i}`,
  );
  const result = {
    ...item,
    feedback: [improvements[0], "분류 없는 원문"],
    squatDetails: {
      feedback: {
        strengths: ["1회차 · 긍정 원문"],
        improvements,
        tips: ["다음 운동 원문"],
      },
    },
  };
  const before = structuredClone(result);
  const summary = summarizeDiaryFeedback(result);
  assert.equal(summary.total, 9);
  assert.equal(summary.sections.length, 1);
  assert.equal(summary.sections[0].title, "개선할 점");
  assert.deepEqual(
    summary.sections[0].messages,
    Array.from({ length: 5 }, (_, i) => `개선 원문 ${i}`),
  );
  assert.deepEqual(result, before);
  const html = render(DiaryFeedbackView, {
    record: item,
    state: { feedback: result.feedback, feedbackSummary: summary },
  });
  assert.equal((html.match(/<li>/g) ?? []).length, 5);
  assert.match(html, /9개 중 5개/);
  assert.match(html, /나머지 피드백은 상세 분석 결과에서/);
  assert.ok(html.includes("/report?analysisId=" + item.analysisId));
});

test("stored categories survive global deduplication and a duplicate retains the improvement classification", () => {
  const result = {
    ...item,
    feedback: ["1회차 · 같은 피드백", "2회차 · 좋은 자세", "추가 원문"],
    squatDetails: {
      feedback: {
        strengths: ["2회차 · 같은 피드백", "3회차 · 좋은 자세"],
        improvements: ["1회차 · 같은 피드백", "4회차 · 개선 원문"],
        tips: ["다음 운동 팁 원문"],
      },
    },
  };
  const summary = summarizeDiaryFeedback(result);
  assert.deepEqual(
    summary.sections.map((section) => section.title),
    ["개선할 점", "잘한 점", "다음 운동 팁", ""],
  );
  assert.deepEqual(summary.sections[3].messages, ["추가 원문"]);
  assert.deepEqual(summary.sections[0].messages, ["같은 피드백", "개선 원문"]);
  assert.deepEqual(summary.sections[1].messages, ["좋은 자세"]);
  const all = summary.sections.flatMap((section) => section.messages);
  assert.equal(all.filter((message) => message === "같은 피드백").length, 1);
  assert.equal(all.length, 5);
});

test("recent feedback removes score-only differences but preserves all measurements and source data", () => {
  const first = "전문가 비교 · 무릎 각도 유사도 94.9점. 평균 차이 12.7°, 4.3%";
  const second = "전문가 비교 · 무릎 각도 유사도 94.1점. 평균 차이 12.7°, 4.3%";
  const summary = summarizeDiaryFeedback({
    ...item,
    feedback: ["1회차 · " + first, "2회차 · " + first, second],
  });
  assert.equal(summary.total, 1);
  assert.deepEqual(summary.sections[0].messages, [
    "전문가 비교 · 무릎 각도 평균 차이 12.7°, 4.3%",
  ]);
  assert.match(first, /94.9점/);
  assert.match(second, /94.1점/);
});

test("PUSHUP and PLANK flat feedback keeps wording and embedded repetition text without invented categories", () => {
  for (const exerciseId of ["PUSHUP", "PLANK"]) {
    const result = {
      ...item,
      exerciseId,
      feedback: [
        "1회차 · 각도 차이 12.7°",
        "2회차 · 각도 차이 12.7°",
        "중간 1회차 · 원문 유지",
        "점수 94.9점",
      ],
      squatDetails: {
        feedback: { improvements: ["다른 종목의 분류 사용 금지"] },
      },
    };
    const before = structuredClone(result);
    const summary = summarizeDiaryFeedback(result);
    assert.equal(summary.sections.length, 1);
    assert.equal(summary.sections[0].title, "");
    assert.deepEqual(summary.sections[0].messages, [
      "각도 차이 12.7°",
      "중간 1회차 · 원문 유지",
    ]);
    assert.deepEqual(result, before);
  }
});

test("the same result request supplies stored categories to the recent feedback view", async (t) => {
  let calls = 0;
  const result = {
    ...item,
    feedback: ["1회차 · 좋은 자세", "2회차 · 좋은 자세", "1회차 · 개선 원문"],
    squatDetails: {
      feedback: {
        strengths: ["1회차 · 좋은 자세"],
        improvements: ["1회차 · 개선 원문"],
      },
    },
  };
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json(result);
  });
  const state = await fetchDiaryFeedback(item);
  assert.equal(calls, 1);
  assert.deepEqual(state.feedback, result.feedback);
  const html = render(DiaryFeedbackView, { record: item, state });
  assert.ok(html.indexOf("개선할 점") < html.indexOf("잘한 점"));
  assert.equal((html.match(/<li>/g) ?? []).length, 2);
  assert.doesNotMatch(html, /회차 ·/);
  assert.match(html, /전체 피드백·상세 결과 보기/);
});
