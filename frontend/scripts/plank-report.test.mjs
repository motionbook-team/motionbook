import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import postcss from "postcss";

const vite = await createServer({
  configFile: false,
  oxc: { jsx: { runtime: "automatic" } },
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: "custom",
  logLevel: "error",
});
after(() => vite.close());
const { default: Report } = await vite.ssrLoadModule(
  "/src/components/analysis/PlankAnalysisReport.jsx",
);
const { adaptPlankReport, plankMeasurement } = await vite.ssrLoadModule(
  "/src/services/plankReportAdapter.js",
);
const fixture = async (name) =>
  JSON.parse(
    await readFile(
      new URL(`./fixtures/plank-report/${name}.json`, import.meta.url),
      "utf8",
    ),
  );
const completed = await fixture("shared-storage");
const withheld = await fixture("unsuitable-reference");
const insufficient = await fixture("observation-insufficient");
const failed = await fixture("analysis-failure");
const render = (result) =>
  renderToStaticMarkup(
    createElement(Report, { result, status: result.jobStatus }),
  );

const finalCases = Object.fromEntries(
  await Promise.all(
    [
      "user-only",
      "shared-storage",
      "unsuitable-reference",
      "observation-insufficient",
    ].map(async (name) => [name, await fixture("final/" + name)]),
  ),
);

const { buildPlankUserReport } = await vite.ssrLoadModule(
  "/src/services/plankUserReport.js",
);
const plain = (html) => html.replace(/<[^>]*>/g, " ");
const forbidden =
  /고정 기하|개인 초기 기준|영상각|표본|채널|사건 후보|종방향|횡방향|모델 [LR]|dataRows|IDENTITY_WITHHELD|HELD_DEPENDENCY|REFERENCE 항목/;
for (const [name, result] of Object.entries(finalCases))
  test(`actual ${name}: original result, null score and readable report preserved`, () => {
    const before = structuredClone(result),
      html = render(result);
    assert.match(html, /플랭크 운동 분석 결과/);
    for (const title of ["자세 유지", "운동 자세", "다음 운동 안내"])
      assert.equal(html.split(`aria-label="${title}"`).length - 1, 1);
    assert.equal(result.score, null);
    assert.deepEqual(result, before);
    assert.ok(!forbidden.test(plain(html)));
    assert.ok(
      !html.includes("0점") &&
        !html.includes("<svg") &&
        !html.includes("<meter"),
    );
  });
test("real user-only and withheld reference remain different", () => {
  assert.match(
    render(finalCases["user-only"]),
    /전문가 영상과는 비교하지 않았어요/,
  );
  assert.match(
    render(withheld),
    /전문가의 자세와는 정확히 비교하기 어려웠어요/,
  );
  assert.match(render(withheld), /1.6초/);
});
test("reference processing is not converted into comparison success", () => {
  const r = structuredClone(finalCases["shared-storage"]);
  r.plankDetails.referenceComparison.comparisonStatus = "WITHHELD";
  assert.match(render(r), /정확히 비교하기 어려웠어요/);
  assert.equal(
    r.plankDetails.referenceComparison.processingStatus,
    "PROCESSED",
  );
});
test("insufficient observation is not failure, no exercise or a zero score", () => {
  const html = render(insufficient);
  assert.match(html, /영상 확인이 어려워요/);
  assert.match(html, /운동을 하지 않았거나 자세가 나빴다는 뜻은 아니에요/);
  assert.ok(!html.includes("분석 실패") && !html.includes("0점"));
});
test("actual failed analysis remains an alert without invented duration", () => {
  const html = render(failed);
  assert.match(html, /분석 실패/);
  assert.match(html, /role="alert"/);
  assert.ok(!html.includes("0.0초"));
});
test("candidate intervals remain separate and are not summed as workout time", () => {
  const html = render(completed);
  assert.match(html, /1.6초/);
  assert.match(html, /1.8초/);
  assert.match(html, /실제 운동한 전체 시간과는 다를 수 있어요/);
  assert.match(html, /나뉜 시간은 더하지 않아요/);
  assert.ok(!html.includes("3.4초"));
});
test("raw feedback survives without rewriting the AI source", () => {
  const before = structuredClone(completed);
  assert.deepEqual(
    adaptPlankReport(completed, completed.jobStatus).feedback.map(
      (x) => x.text,
    ),
    completed.feedback,
  );
  render(completed);
  assert.deepEqual(completed, before);
});
for (const [value, expected] of [
  [0, "0.0초"],
  [null, "관측값 없음"],
  [undefined, "정보 미제공"],
  [-1, "확인할 수 없는 값"],
  ["0", "확인할 수 없는 값"],
])
  test(`measurement ${String(value)} is never coerced`, () => {
    assert.equal(
      plankMeasurement(value === undefined ? {} : { value }, "value"),
      expected,
    );
  });
test("missing optional report fields do not invent metrics", () => {
  const r = structuredClone(completed);
  r.plankDetails = { sets: [], mandatoryHolds: [], feedbackEvidence: [] };
  r.feedback = [];
  const html = render(r);
  assert.ok(!html.includes("0.0초") && !html.includes("0점"));
  assert.match(html, /확인하기 어려워요/);
});
for (const version of [undefined, 0, 2])
  test(`unsupported schema ${version} stays rejected`, () => {
    const html = render({ ...completed, resultSchemaVersion: version });
    assert.match(html, /지원하지 않는 결과 스키마/);
    assert.ok(!html.includes("1.6초"));
  });
for (const patch of [
  { exerciseId: "SQUAT" },
  { analysisMode: "COMMON_COMPARISON" },
  { score: 0 },
  { score: undefined },
])
  test(`invalid observation identity ${JSON.stringify(patch)} stays rejected`, () => {
    const html = render({ ...completed, ...patch });
    assert.match(html, /role="alert"/);
    assert.ok(!html.includes("1.6초"));
  });
test("sensitive metadata and research messages never leak into the user report", () => {
  const r = structuredClone(completed);
  r.feedback = [
    "C:\\private\\secret.mp4",
    "Bearer example-private-token",
    "모델 L q 0.2 채널 4",
  ];
  const html = render(r);
  assert.ok(
    !html.includes("example-private-token") &&
      !html.includes("secret.mp4") &&
      !forbidden.test(plain(html)),
  );
});
test("one collapsed user detail replaces cross links and long card lists", () => {
  const html = render(completed);
  assert.equal((html.match(/<details/g) ?? []).length, 1);
  assert.ok(!/<details[^>]*\bopen/.test(html));
  assert.match(html, /내 운동 자세 자세히 보기/);
  for (const s of [
    "다른 영역과 연결된",
    "관련 설명 보기",
    "추가 설명 ",
    "원본 판단 보류",
    "연결된 근거 목록",
  ])
    assert.ok(!html.includes(s));
});
test("each card contains at most three sentences", () => {
  for (const card of buildPlankUserReport(completed, "COMPLETED").cards)
    assert.ok(card.sentences.length + 1 <= 3);
});
test("repeated holds are grouped without changing the originals", () => {
  const r = structuredClone(completed);
  r.plankDetails.mandatoryHolds = [
    { reason: "CONTINUITY_UNCERTAIN" },
    { reason: "CONTINUITY_UNCERTAIN" },
  ];
  const before = structuredClone(r);
  const model = buildPlankUserReport(r, "COMPLETED");
  assert.equal(
    model.uncertainties.filter((x) => x.includes("중간에 자세를 계속")).length,
    1,
  );
  assert.deepEqual(r, before);
});
test("clip boundary uncertainty is combined and remains visible", () => {
  const r = structuredClone(completed);
  r.plankDetails.sets = [];
  r.plankDetails.mandatoryHolds = [
    { reason: "LEFT_CENSORED_CLIP" },
    { reason: "RIGHT_CENSORED_CLIP" },
  ];
  const html = render(r);
  assert.equal((html.match(/운동을 언제 시작하고 마쳤는지/g) ?? []).length, 1);
});
test("seconds truncate without changing non-time units or source values", () => {
  for (const [value, expected] of [
    [1, "1.0초"],
    [1.999, "1.9초"],
    [10.828667, "10.8초"],
  ])
    assert.equal(plankMeasurement({ value }, "value"), expected);
  assert.equal(plankMeasurement({ value: 12.345 }, "value", "도"), "12.345도");
});
test("desktop two-column cards and one-column mobile layout stay local", async () => {
  const css = await readFile(
    new URL(
      "../src/components/analysis/PlankAnalysisReport.module.css",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(css, /grid-template-columns:\s*repeat\(2/);
  assert.match(css, /@media \(max-width: 680px\)/);
  assert.match(css, /\.userAxes,[\s\S]*?grid-template-columns: 1fr/);
});
test("offline preview still has one normal report and a separate test-case selector", async () => {
  const script = fileURLToPath(
    new URL("./plank-report-preview.mjs", import.meta.url),
  );
  execFileSync(process.execPath, [script]);
  const html = await readFile(
    new URL("../../plank-report-preview.html", import.meta.url),
    "utf8",
  );
  assert.match(html, /플랭크 운동 분석 결과/);
  assert.ok(!html.includes('role="tab"'));
});
