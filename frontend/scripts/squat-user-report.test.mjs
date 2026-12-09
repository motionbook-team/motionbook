import assert from "node:assert/strict";
import { test, after } from "node:test";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
const vite = await createServer({
  configFile: false,
  oxc: { jsx: { runtime: "automatic" } },
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: "custom",
  logLevel: "error",
});
after(() => vite.close());
const {
  default: Report,
  squatUserReport,
  squatScoreDisplay,
} = await vite.ssrLoadModule("/src/components/analysis/SquatUserReport.jsx");
const { ReportStatusNotice } = await vite.ssrLoadModule(
  "/src/pages/LiveAnalysisReport.jsx",
);
const result = JSON.parse(
  await readFile(
    new URL("./fixtures/squat-user-report/completed.json", import.meta.url),
    "utf8",
  ),
);
const render = (value) =>
  renderToStaticMarkup(createElement(Report, { result: value }));
test("actual stored result renders three feedback and four expert cards with stored scores and no mutation", () => {
  const before = JSON.stringify(result);
  const html = render(result);
  for (const title of [
    "스쿼트 운동 분석 결과",
    "앉는 깊이",
    "상체 자세",
    "동작 속도",
    "잘한 점",
    "개선할 점",
    "다음 운동 팁",
    "움직임 조절",
    "2회",
  ])
    assert.ok(html.includes(title));
  assert.doesNotMatch(html, /<meter|<details open/);
  assert.match(html, /종합 점수 92 \/ 100점/);
  assert.match(html, /stroke-dasharray="92 100"/);
  assert.equal((html.match(/<progress/g) ?? []).length, 6);
  assert.equal(JSON.stringify(result), before);
  assert.equal((html.match(/<details/g) ?? []).length, 1);
  assert.doesNotMatch(
    html,
    /다음 운동에서는 이렇게 해보세요|<h[23]>끝까지 일어나기/,
  );
});
test("scores alone cannot produce posture feedback", () => {
  const model = squatUserReport({
    score: 100,
    squatDetails: { basicScore: 100, expertScore: 100 },
  });
  assert.ok(model.cards.every((card) => card.messages.length === 0));
  assert.equal(model.completed, null);
});
test("expert measurements survive, score-based coaching is never displayed", () => {
  const model = squatUserReport(result);
  assert.match(model.expert[0], /9.8°/);
  assert.doesNotMatch(
    model.expert.join(""),
    /\d+(?:\.\d+)?점|잘 맞|안정적인 리듬/,
  );
});
test("repeated feedback is deduplicated, improvements and complete evidence remain", () => {
  const model = squatUserReport(result);
  assert.equal(model.strengths.length, 3);
  assert.equal(model.improvements.length, 1);
  assert.ok(render(result).includes("내 운동 자세 자세히 보기"));
});
test("missing expert comparison is distinct from analysis failure", () => {
  const value = structuredClone(result);
  value.feedback = [];
  value.squatDetails.feedback.expertComparison = [];
  assert.match(render(value), /전문가와 비교한 자세 정보가 없어요/);
  const failure = renderToStaticMarkup(
    createElement(ReportStatusNotice, { statusInfo: { status: "FAILED" } }),
  );
  assert.match(failure, /분석을 완료하지 못했습니다/);
  assert.doesNotMatch(failure, /분석 완료/);
});
test("unknown or zero repetition count is preserved without inventing statistics", () => {
  const value = structuredClone(result);
  value.squatDetails.repetitions.completed = 0;
  assert.match(render(value), /0회/);
  value.squatDetails.repetitions.completed = null;
  assert.match(render(value), /확인할 수 없어요/);
});

test("expert card order and measurements are preserved without knee wobble or correctness claims", () => {
  const report = squatUserReport(result);
  assert.deepEqual(
    report.cards.map((c) => c.title),
    ["앉는 깊이", "상체 자세", "동작 속도", "움직임 조절"],
  );
  const knee = report.cards[3].messages.join("");
  assert.match(knee, /무릎을 굽히고 펴는 움직임이 전문가 영상과 비슷/);
  assert.doesNotMatch(knee, /흔들|균형|잘못|정확|더 굽|덜 굽/);
  assert.match(report.cards[0].messages.join(""), /차이가 있었어요/);
  assert.match(
    report.cards[2].messages.join(""),
    /일어설 때보다 내려갈 때.*차이가 더 컸어요/,
  );
  assert.ok(
    report.cards.every((card) => card.messages.every((m) => !/[\d°%]/.test(m))),
  );
  assert.match(report.expert.join(""), /11.4%/);
  assert.match(report.expert.join(""), /24.8%.*4.3%/);
});

test("existing similarity boundary changes prose without exposing numbers or guessing physical direction", () => {
  for (const [score, expected] of [
    [85, /비슷했어요/],
    [84, /차이가 있었어요/],
  ]) {
    const value = structuredClone(result);
    value.feedback = [];
    value.squatDetails.feedback.expertComparison =
      value.squatDetails.feedback.expertComparison.map((m) =>
        m.replace(/\d+(?:\.\d+)?점/, `${score}점`),
      );
    const report = squatUserReport(value);
    for (const card of report.cards) {
      assert.match(card.messages[0], expected);
      assert.doesNotMatch(
        card.messages[0],
        /[\d°%]|빠르|느리|더 앞으로|덜 앉|더 깊|높았|낮았|흔들|균형/,
      );
    }
  }
});

test("visible expert cards have no measurements; the single disclosure retains exact original evidence", () => {
  const html = render(result);
  const expertSection = html
    .split("전문가 영상 비교 피드백")[1]
    .split("<details")[0];
  assert.doesNotMatch(
    expertSection.replace(/<[^>]*>/g, ""),
    /°|%|허벅지 길이 기준|평균 각도/,
  );
  const detail = html.split("<details")[1];
  for (const measurement of [
    "9.8°",
    "3.7°",
    "1.8°",
    "11.4%",
    "허벅지 길이 기준",
    "24.8%",
    "4.3%",
  ])
    assert.ok(detail.includes(measurement));
  assert.doesNotMatch(detail, /\d+(?:\.\d+)?점|점수/);
});

test("phase contrast follows measured absolute differences without inventing faster or slower movement", () => {
  const value = structuredClone(result);
  value.feedback = [];
  value.squatDetails.feedback.expertComparison = [
    "전문가 비교 · 타이밍 유사도 60점. 평균 시간 차이는 하강 4.3%, 상승 24.8%였어요.",
  ];
  const text = squatUserReport(value).cards[2].messages[0];
  assert.match(text, /내려갈 때보다 일어설 때.*차이가 더 컸어요/);
  assert.doesNotMatch(text, /빠르|느리|%|\d/);
});

test("feedback is shown once, excess feedback is retained in the single disclosure", () => {
  const value = structuredClone(result);
  value.squatDetails.feedback.tips.push(
    value.squatDetails.feedback.improvements[0],
  );
  value.squatDetails.feedback.strengths.push("추가로 확인된 자세 안내예요.");
  const report = squatUserReport(value);
  assert.ok(report.tips.every((m) => !report.improvements.includes(m)));
  const html = render(value);
  const tip = report.tips[0];
  assert.equal(html.split(tip).length - 1, 1);
  assert.equal(html.split("추가로 확인된 자세 안내예요.").length - 1, 1);
  assert.match(
    html,
    /반복 동작마다 자세가 달라 잘한 점과 개선할 점이 함께 있을 수 있어요/,
  );
  assert.match(html, /얕게 앉은 시도: 0회/);
  assert.match(html, /끝까지 마치지 못한 시도: 0회/);
});

test("unavailable expert reason survives and absent measurements cannot yield a guessed assessment", () => {
  const value = structuredClone(result);
  value.feedback = [];
  value.squatDetails.feedback.expertComparison = [
    "전문가 비교 · 기준 영상과 촬영 방향이 달라 비교할 수 없어요.",
    "전문가 비교 · 무릎 각도 유사도 95점.",
  ];
  const html = render(value);
  assert.match(html, /촬영 방향이 달라 비교할 수 없어요/);
  assert.doesNotMatch(html, /95점|잘 맞아요/);
  assert.match(squatUserReport(value).cards[3].messages[0], /자세한 비교 내용/);
});

test("final score rounds without falling back to basic or detailed scores; null and zero differ", () => {
  for (const [value, expected] of [
    [83.90267499999999, 84],
    [91.806429, 92],
    [0, 0],
    [null, null],
    [undefined, null],
    [NaN, null],
    [Infinity, null],
    [-1, null],
    [101, null],
    ["90", null],
  ]) {
    const input = { ...structuredClone(result), score: value };
    assert.equal(squatScoreDisplay(input).score, expected);
    const html = render(input);
    if (expected === null) {
      assert.match(html, /표시할 종합 점수가 없습니다/);
      assert.doesNotMatch(html, /stroke-dasharray/);
    } else {
      assert.ok(html.includes(`종합 점수 ${expected} / 100점`));
      assert.ok(html.includes(`stroke-dasharray="${expected} 100"`));
    }
    assert.doesNotMatch(html, /NaN|Infinity/);
  }
});

test("item scores reuse raw API values, each label and bar agree, and missing scores stay absent", () => {
  const model = squatScoreDisplay(result);
  assert.deepEqual(model.expert, [81, 94.9, 80.6, 85]);
  const html = render(result);
  for (const [label, value] of [
    ["앉는 깊이", 81],
    ["상체 자세", 95],
    ["동작 속도", 81],
    ["움직임 조절", 85],
  ]) {
    assert.ok(
      html.includes(`aria-label="${label} 점수" max="100" value="${value}"`),
    );
  }
  const missing = {
    exerciseId: "SQUAT",
    analysisMode: "PRECISION",
    score: null,
    squatDetails: { basicScore: 0, expertScore: null },
  };
  assert.deepEqual(
    squatScoreDisplay(missing).breakdown.map((x) => x.value),
    [0],
  );
  assert.deepEqual(squatScoreDisplay(missing).expert, [null, null, null, null]);
  assert.equal((render(missing).match(/<progress/g) ?? []).length, 1);
});

test("zero and conflicting expert scores are not invented or averaged", () => {
  const input = {
    exerciseId: "SQUAT",
    analysisMode: "PRECISION",
    score: 0,
    feedback: ["전문가 비교 · 깊이 유사도 0점."],
  };
  assert.equal(squatScoreDisplay(input).expert[0], 0);
  assert.match(
    render(input),
    /aria-label="앉는 깊이 점수" max="100" value="0"/,
  );
  input.feedback.push("전문가 비교 · 깊이 유사도 50점.");
  assert.equal(squatScoreDisplay(input).expert[0], null);
});

test("score restoration is limited to SQUAT precision and preserves feedback and repetitions", () => {
  for (const [exerciseId, analysisMode] of [
    ["SQUAT", "COMMON_COMPARISON"],
    ["PUSHUP", "PRECISION"],
    ["PLANK", "PRECISION"],
  ]) {
    const input = { ...result, exerciseId, analysisMode };
    assert.equal(squatScoreDisplay(input), null);
    assert.doesNotMatch(render(input), /<progress|종합 점수|stroke-dasharray/);
  }
  assert.equal(squatUserReport(result).completed, 2);
  const value = structuredClone(result);
  value.score = null;
  assert.deepEqual(squatUserReport(value), squatUserReport(result));
});
