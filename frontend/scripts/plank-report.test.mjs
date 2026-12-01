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
const referenceSection = (html) =>
  html.match(
    /<section[^>]*aria-label="기준 영상 비교"[\s\S]*?<\/section>/,
  )?.[0] ?? "";

test("final actual user-only preserves local observations and distinguishes a reference not requested", () => {
  const result = finalCases["user-only"],
    before = structuredClone(result),
    html = render(result);
  for (const text of [
    "분석 완료",
    "1.6초",
    "1.8초",
    "고정 기준",
    "자신의 처음 자세",
  ])
    assert.ok(html.includes(text));
  assert.ok(
    referenceSection(html).includes("처리 미요청") &&
      referenceSection(html).includes("비교 요청 없음"),
  );
  assert.ok(!html.includes("0점") && !html.includes("/ 100점"));
  assert.deepEqual(result, before);
});

test("final actual reference-included result shows processing separately from comparison availability", () => {
  const result = finalCases["shared-storage"],
    html = render(result),
    reference = referenceSection(html);
  for (const text of [
    "기준 영상 처리 상태",
    "기준 처리 완료",
    "기준 영상 비교 상태",
    "확인된 자세에서 비교 가능",
  ])
    assert.ok(reference.includes(text), text);
  assert.ok(!reference.includes("비교 요청 없음") && !html.includes("16개"));
  assert.deepEqual(
    adaptPlankReport(result, result.jobStatus).feedback.map(
      (item) => item.text,
    ),
    result.feedback,
  );
});

test("final actual withheld reference leaves user and fixed/initial observations available", () => {
  const result = finalCases["unsuitable-reference"],
    before = structuredClone(result),
    html = render(result);
  assert.ok(
    html.includes("전문가 기준 비교 보류") &&
      html.includes("기준 영상의 관측이 부족합니다") &&
      html.includes("1.6초"),
  );
  const set = adaptPlankReport(result, result.jobStatus).sets[0];
  assert.equal(set.alignment.fixed.status, "AVAILABLE");
  assert.equal(set.alignment.initial.status, "AVAILABLE");
  assert.equal(set.alignment.expert.status, "WITHHELD");
  assert.ok(
    html.includes("고정 기준") &&
      html.includes("자신의 처음 자세") &&
      html.includes("비교 가능한 관측 있음"),
  );
  assert.deepEqual(result, before);
});

test("final actual insufficient observations are neither failed execution nor no exercise nor zero score", () => {
  const result = finalCases["observation-insufficient"],
    html = render(result);
  assert.ok(
    html.includes("관측 부족 · 비교 불가") &&
      html.includes("사람을 관측하지 못했습니다") &&
      html.includes('role="status"'),
  );
  assert.ok(
    !html.includes("0점") &&
      !html.includes("운동 미수행") &&
      !html.includes("분석을 완료하지 못했습니다") &&
      !html.includes("지속성 핵심 결과"),
  );
  assert.equal(result.score, null);
});

test("synthetic processed-but-withheld comparison does not collapse processing and comparison statuses", () => {
  const result = structuredClone(finalCases["shared-storage"]);
  result.plankDetails.referenceComparison.comparisonStatus = "WITHHELD";
  const reference = referenceSection(render(result));
  assert.ok(
    reference.includes("기준 처리 완료") && reference.includes("판단 보류"),
  );
  assert.ok(!reference.includes("기준 처리 보류"));
});

test("completed observation renders four axes and interval durations without scores", () => {
  const original = structuredClone(completed);
  const html = render(completed);
  for (const text of [
    "운동 분석 리포트",
    "분석 완료",
    "7.9초",
    "2개",
    "지속성",
    "정렬",
    "안정성",
    "회복",
    "1.6초",
    "1.8초",
    "구간 1",
    "구간 2",
  ])
    assert.ok(html.includes(text), text);
  assert.ok(
    !html.includes("/ 100") &&
      !html.includes("0점") &&
      !html.includes("<svg") &&
      !html.includes("<meter"),
  );
  assert.deepEqual(completed, original);
});

test("actual reference-withheld result preserves completed user observations and local bases", () => {
  const html = render(withheld);
  for (const text of [
    "분석 완료",
    "기준 영상의 관측이 부족합니다",
    "1.6초",
    "고정 기준",
    "자신의 처음 자세",
    "판단 보류",
  ])
    assert.ok(html.includes(text));
  assert.ok(!html.includes("분석을 완료하지 못했습니다"));
});

test("actual observation-insufficient result remains distinct from execution failure", () => {
  const html = render(insufficient);
  assert.ok(
    html.includes("관측 부족 · 비교 불가") &&
      html.includes("사람을 관측하지 못했습니다"),
  );
  for (const text of [
    "분석을 완료하지 못했습니다",
    "0점",
    "지속성 핵심 결과",
    "기준별 비교 결과 보기",
  ])
    assert.ok(!html.includes(text));
});

test("actual execution failure is a safe terminal notice without fabricated observations", () => {
  const html = render(failed);
  assert.ok(
    html.includes("분석 실패") && html.includes("분석을 완료하지 못했습니다"),
  );
  assert.ok(
    !html.includes("플랭크 자세가 확인된 시간 0") &&
      !html.includes("세트 후보 0"),
  );
  assert.ok(!html.includes("ANALYSIS_EXECUTION_FAILED"));
});

test("actual uncertainty, clip boundary and related candidates are not merged or timed as a workout", () => {
  const before = structuredClone(completed),
    html = render(completed);
  assert.ok(
    html.includes("계속 유지했는지 확인") &&
      html.includes("확인하기 어려웠습니다"),
  );
  assert.ok(
    html.includes("시간을 합산하지 않습니다") &&
      html.includes("실제 운동 유지 시간으로 단정하지 않습니다"),
  );
  assert.ok(!html.includes("3.4초") && !html.includes("후보 시간"));
  assert.deepEqual(completed, before);
});

test("friendly feedback preserves source meaning without exposing technical evidence", () => {
  const before = structuredClone(completed),
    report = adaptPlankReport(completed, completed.jobStatus),
    html = render(completed);
  assert.deepEqual(
    report.feedback.map((item) => item.text),
    completed.feedback,
  );
  assert.equal((html.match(/1\.6초/g) ?? []).length, 1);
  assert.ok(
    !html.includes("근거: 세트 후보 자료") &&
      html.includes(
        "경험적 기준의 교육적 타당성과 효과는 별도로 검증되지 않았습니다",
      ),
  );
  assert.deepEqual(completed, before);
});

// Synthetic defensive cases below mutate actual fixtures; they are not actual runs.
test("synthetic zero, explicit null, missing and malformed measurements remain distinct", () => {
  assert.equal(plankMeasurement({ value: 0 }, "value"), "0.0초");
  assert.equal(plankMeasurement({ value: null }, "value"), "관측값 없음");
  assert.equal(plankMeasurement({}, "value"), "정보 미제공");
  for (const value of ["0", -1, Infinity, NaN, {}])
    assert.equal(plankMeasurement({ value }, "value"), "확인할 수 없는 값");
  const data = structuredClone(completed);
  data.plankDetails.sets[0].continuity.observedSupportSeconds = 0;
  data.plankDetails.sets[0].continuity.endCandidateSeconds = null;
  delete data.plankDetails.sets[0].continuity.confirmedAtSeconds;
  const html = render(data);
  assert.ok(html.includes("0.0초") && !html.includes("0점"));
  assert.equal(data.plankDetails.sets[0].continuity.endCandidateSeconds, null);
  assert.ok(
    !Object.hasOwn(data.plankDetails.sets[0].continuity, "confirmedAtSeconds"),
  );
});

test("synthetic optional omissions, nulls and empty collections do not crash or fabricate statistics", () => {
  const data = structuredClone(completed);
  data.feedback = [];
  data.plankDetails = { sets: [], feedbackEvidence: [], mandatoryHolds: [] };
  const html = render(data);
  for (const text of ["정보 미제공", "0개", "판단 보류 항목이 없습니다"])
    assert.ok(html.includes(text));
  assert.ok(!html.includes("0.0초") && !html.includes("0점"));
  data.plankDetails.sets = [
    {
      setId: 1,
      continuity: null,
      observation: null,
      alignment: null,
      recovery: null,
      stability: null,
    },
  ];
  assert.doesNotThrow(() => render(data));
});

test("synthetic unsupported and missing schema versions do not fall back to v1", () => {
  for (const resultSchemaVersion of [2, null, undefined, "1"]) {
    const html = render({ ...completed, resultSchemaVersion });
    assert.ok(html.includes("지원하지 않는 결과 스키마 버전"));
    assert.ok(!html.includes("1.6초"));
  }
});

test("synthetic non-observation identities and numeric or omitted scores are rejected", () => {
  for (const patch of [
    { exerciseId: "SQUAT" },
    { analysisMode: "COMMON_COMPARISON" },
    { resultKind: "SCORED" },
    { score: 0 },
    { score: undefined },
    { jobStatus: "QUEUED" },
    { plankDetails: null },
  ]) {
    const html = render({ ...completed, ...patch });
    assert.ok(html.includes('role="alert"'));
    assert.ok(!html.includes("1.6초"));
  }
});

test("synthetic metadata, artifact URLs, paths and credentials never reach the rendered report", () => {
  const data = structuredClone(completed);
  data.plankDetails.provenance = {
    path: "C:\\private\\upload.mp4",
    secret: "test-private-secret",
  };
  data.artifacts = [
    {
      key: "SETS",
      url: "https://invalid.test/private",
      path: "/home/member/input.mp4",
    },
  ];
  data.feedback.push(
    "C:\\private\\upload.mp4",
    "X-Plank-Internal-Key: test-private-secret",
  );
  data.plankDetails.mandatoryHolds.push({
    reason: "/home/member/input.mp4",
    evidence: { artifactKey: "https://invalid.test/private" },
  });
  const html = render(data);
  for (const text of [
    "C:\\private",
    "test-private-secret",
    "invalid.test",
    "/home/member",
    completed.analysisId,
    completed.plankDetails.provenance.videoSha256,
  ])
    assert.ok(!html.includes(text), text);
  assert.equal((html.match(/1\.6초/g) ?? []).length, 1);
});

test("native disclosure markup and responsive styles stay scoped; no inferred timeline is emitted", async () => {
  const html = render(completed);
  assert.ok(
    html.includes("<details") &&
      html.includes("<summary") &&
      html.includes("기준별 비교 결과 보기"),
  );
  assert.ok(!html.includes("수행 중 관측된 주요 변화와 시간 정보"));
  assert.ok(
    !html.includes("<video") &&
      !html.includes("<iframe") &&
      !html.includes("<script"),
  );
  const css = await readFile(
    new URL(
      "../src/components/analysis/PlankAnalysisReport.module.css",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(css, /@media/);
  assert.match(css, /focus-visible/);
  assert.ok(!css.includes(":root") && !css.includes(":global"));
});

test("production files have no mock imports, API calls, router or common-file writes", async () => {
  for (const file of [
    "../src/components/analysis/PlankAnalysisReport.jsx",
    "../src/services/plankReportAdapter.js",
  ]) {
    const source = await readFile(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(
      source,
      /\bfetch\s*\(|axios|kakaoPaymentApi|analysisApi|react-router|fixtures\//,
    );
  }
});

test("simplified UI exposes four cards and omits research metrics even inside disclosures", () => {
  const html = render(completed);
  for (const axis of ["지속성", "정렬", "안정성", "회복"])
    assert.ok(html.includes(`aria-label="${axis} 핵심 결과"`));
  assert.ok(
    html.includes("추가 확인이 필요한 관측") &&
      !html.includes("정렬 · 기준별 관측"),
  );
  for (const match of html.matchAll(/<details\b[^>]*>/g))
    assert.ok(!/\sopen(?:\s|=|>)/.test(match[0]));
  for (const text of [
    "채널",
    "표본",
    "사건 후보",
    "모델 L",
    "모델 R",
    "축 수직 편차",
    "축 투영",
    "연속성 보류",
    "후보 시간",
  ])
    assert.ok(!html.includes(text), text);
});

test("core feedback is limited to three original messages and full feedback remains in disclosure", () => {
  // Synthetic presentation-only case: the original two messages plus three test messages.
  const result = structuredClone(completed);
  result.feedback.push(
    "추가 관측 문구 A",
    "추가 관측 문구 B",
    "추가 관측 문구 C",
  );
  const html = render(result);
  const core = html.match(
    /<section[^>]*aria-label="핵심 피드백"[\s\S]*?<\/section>/,
  )[0];
  const feedbackList = core.match(
    /<ul class="[^"]*feedbackList[^"]*"[\s\S]*?<\/ul>/,
  )[0];
  assert.equal((feedbackList.match(/<li\b/g) ?? []).length, 3);
  assert.ok(
    core.includes("추가 관측 문구 A") &&
      core.includes("추가 관측 문구 B") &&
      core.includes("추가 관측 문구 C"),
  );
  assert.ok(!html.includes('data-report-detail="feedback"'));
  for (const text of [
    "추가 관측 문구 A",
    "추가 관측 문구 B",
    "추가 관측 문구 C",
  ])
    assert.ok(html.includes(text));
});

test("critical reference hold and insufficient observations remain above collapsed details", () => {
  const html = render(finalCases["unsuitable-reference"]),
    beforeDetails = html.slice(0, html.indexOf("<details"));
  assert.ok(
    beforeDetails.includes("전문가 기준 비교 보류") &&
      beforeDetails.includes("기준 영상의 관측이 부족합니다") &&
      beforeDetails.includes(
        "사용자 자체 관측과 다른 기준의 유효한 결과는 유지합니다",
      ),
  );
  const insufficientHtml = render(finalCases["observation-insufficient"]);
  assert.ok(
    insufficientHtml.includes("자세를 충분히 확인할 수 없습니다") &&
      !insufficientHtml.includes("지속성 핵심 결과"),
  );
});

test("offline preview shows one case and tab click/keyboard logic selects exactly one panel", async () => {
  const output = execFileSync(
    process.execPath,
    [
      fileURLToPath(new URL("./plank-report-preview.mjs", import.meta.url)),
      "--test-cases",
    ],
    {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      encoding: "utf8",
    },
  );
  const preview = await readFile(output.trim().split(/\r?\n/)[0], "utf8");
  const panels = [...preview.matchAll(/<article\b[^>]*role="tabpanel"[^>]*>/g)];
  assert.equal(panels.length, 5);
  assert.equal(
    panels.filter(([tag]) => /\shidden(?:\s|>)/.test(tag)).length,
    4,
  );
  assert.equal((preview.match(/<button\b[^>]*role="tab"/g) ?? []).length, 5);
  const developerMenu = preview.match(/<details class="previewDev"[^>]*>/)[0];
  assert.ok(!/\sopen(?:\s|=|>)/.test(developerMenu));
  assert.ok(
    preview.indexOf('class="previewDev"') >
      preview.indexOf('id="plank-case-4"'),
  );
  assert.match(
    preview,
    /id="plank-tab-0"[^>]*aria-selected="true"[^>]*>기준 영상 포함/,
  );
  assert.ok(
    panels[0][0].includes('id="plank-case-0"') &&
      !panels[0][0].includes(" hidden"),
  );

  for (const label of [
    "사용자 단독 분석",
    "기준 영상 포함",
    "기준 비교 보류",
    "사용자 관측 부족",
    "분석 실패",
  ])
    assert.ok(preview.includes(label));
  const tabs = Array.from({ length: 5 }, () => ({
    attrs: {},
    events: {},
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    addEventListener(k, fn) {
      this.events[k] = fn;
    },
    focus() {
      this.focused = true;
    },
  }));
  const states = Array.from({ length: 5 }, (_, index) => ({
    hidden: index !== 0,
  }));
  const script = preview.match(/<script>([\s\S]*?)<\/script>/)[1];
  runInNewContext(script, {
    document: {
      querySelectorAll(selector) {
        return selector === '[role="tab"]' ? tabs : states;
      },
    },
  });
  for (let index = 0; index < 5; index++) {
    tabs[index].events.click();
    assert.equal(states.filter((panel) => !panel.hidden).length, 1);
    assert.equal(states[index].hidden, false);
    assert.equal(tabs[index].attrs["aria-selected"], "true");
  }
  let prevented = false;
  tabs[4].events.keydown({
    key: "ArrowRight",
    preventDefault() {
      prevented = true;
    },
  });
  assert.equal(states[0].hidden, false);
  assert.equal(prevented, true);
  assert.equal(tabs[0].focused, true);
  tabs[0].events.keydown({ key: "End", preventDefault() {} });
  assert.equal(states[4].hidden, false);
  tabs[4].events.keydown({ key: "Home", preventDefault() {} });
  assert.equal(states[0].hidden, false);
  tabs[0].events.keydown({ key: "ArrowLeft", preventDefault() {} });
  assert.equal(states[4].hidden, false);
  const css = preview.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.ok(
    css.includes("--forest:") &&
      css.includes("--font:") &&
      css.includes("var(--forest)"),
  );
  assert.ok(css.includes(".previewPanel[hidden]"));
  // The Google Fonts URL contains semicolons. A truncated @import leaves
  // invalid selector text before :root, so string presence alone is insufficient.
  const parsed = postcss.parse(css);
  const tokens = new Map();
  parsed.walkRules(":root", (rule) => {
    rule.walkDecls((declaration) =>
      tokens.set(declaration.prop, declaration.value),
    );
  });
  assert.equal(tokens.get("--paper"), "#f7f7f3");
  assert.equal(tokens.get("--forest"), "#293c30");
  assert.equal(tokens.get("--lime"), "#dceaac");
  assert.equal(tokens.get("--radius-surface"), "6px");
  assert.ok(
    !css.includes("fonts.googleapis.com") && !css.includes("display=swap"),
  );

  assert.match(css, /--radius-surface:\s*6px/);
  assert.match(css, /width:min\(1320px,calc\(100% - 88px\)\)/);
  assert.match(
    css,
    /\.previewTabs button\[aria-selected="true"\]\s*\{[^}]*background:var\(--forest\);[^}]*color:var\(--white\)/,
  );
  assert.match(
    css,
    /height:\s*auto;[^}]*background:\s*transparent;[^}]*border:\s*0;/,
  );

  const classes = preview
    .match(/<section class="([^"]+)" aria-label="PLANK 관측형 분석 보고서"/)[1]
    .split(" ");
  for (const name of classes)
    assert.ok(css.includes("." + name), `Scoped style missing: ${name}`);
  assert.ok(!preview.includes('src="http') && !script.includes("fetch("));
});

test("compact styles define desktop two columns and a single mobile column without changing global CSS", async () => {
  const css = await readFile(
    new URL(
      "../src/components/analysis/PlankAnalysisReport.module.css",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(
    css,
    /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/,
  );
  assert.match(
    css,
    /@media\s*\(max-width:\s*680px\)[\s\S]*?\.axes\s*\{\s*grid-template-columns:\s*1fr/,
  );
  assert.ok(!css.includes(":global") && !css.includes(":root"));
});

function nextObservationSection(result) {
  return render(result).match(
    /<section[^>]*aria-label="다음 수행에서 확인할 부분"[\s\S]*?<\/section>/,
  )[0];
}

test("friendly wording changes display labels while preserving raw feedback and measurements", () => {
  const before = structuredClone(completed),
    html = render(completed);
  for (const text of [
    "플랭크 구간 확인",
    "플랭크 자세가 확인된 시간",
    "구간 1",
    "자신의 처음 자세",
  ])
    assert.ok(html.includes(text));
  assert.ok(
    !html.includes("지지 자세 관측") &&
      !html.includes("연속성 보류") &&
      !html.includes("후보 시간"),
  );
  assert.deepEqual(completed, before);
});

test("repeated hold reasons produce one plain-language explanation on the main screen", () => {
  const result = structuredClone(completed);
  result.plankDetails.sets = [];
  result.plankDetails.mandatoryHolds = [
    { reason: "CONTINUITY_UNCERTAIN", setId: 1 },
    { reason: "CONTINUITY_UNCERTAIN", setId: 1 },
  ];
  const section = nextObservationSection(result);
  assert.equal(
    (
      section.match(
        /일부 구간에서는 플랭크 자세를 계속 유지했는지 확인하기 어려웠습니다/g,
      ) ?? []
    ).length,
    1,
  );
  assert.equal((section.match(/<li\b/g) ?? []).length, 1);
  assert.ok(
    !section.includes("운동 시작 전부터") && !section.includes("근거:"),
  );
});

test("filming guidance is conditional on actual onset and clip-ending uncertainty", () => {
  const result = structuredClone(completed);
  result.plankDetails.sets = [];
  result.plankDetails.mandatoryHolds = [];
  assert.ok(!nextObservationSection(result).includes("다음 촬영"));
  result.plankDetails.mandatoryHolds = [{ reason: "ONSET_UNCERTAIN" }];
  let section = nextObservationSection(result);
  assert.ok(
    section.includes("운동 시작 전부터") &&
      !section.includes("자세를 완전히 풀 때까지"),
  );
  result.plankDetails.mandatoryHolds.push({ reason: "RIGHT_CENSORED_CLIP" });
  section = nextObservationSection(result);
  assert.ok(section.includes("운동 시작 전부터 자세를 완전히 풀 때까지"));
  assert.ok(
    !section.includes("중간에 자세를 풀었") &&
      !section.includes("피로") &&
      !section.includes("근력 부족"),
  );
});

test("normal offline preview has no scenario selector and uses reference-included data", async () => {
  const output = execFileSync(
    process.execPath,
    [fileURLToPath(new URL("./plank-report-preview.mjs", import.meta.url))],
    { cwd: fileURLToPath(new URL("../", import.meta.url)), encoding: "utf8" },
  );
  const html = await readFile(output.trim().split(/\r?\n/)[0], "utf8");
  assert.ok(
    !html.includes('class="previewDev"') &&
      !html.includes('role="tab"') &&
      !html.includes('role="tabpanel"') &&
      !html.includes("<script>"),
  );
  assert.equal(
    (html.match(/aria-label="PLANK 관측형 분석 보고서"/g) ?? []).length,
    1,
  );
  assert.ok(html.includes("확인된 자세에서 비교 가능"));
});

test("observations group each interval once, deduplicate reasons and preserve input evidence", () => {
  const result = structuredClone(completed);
  result.plankDetails.sets.forEach(
    (set) =>
      (set.holds = [
        { reason: "CONTINUITY_UNCERTAIN" },
        { reason: "CONTINUITY_UNCERTAIN" },
      ]),
  );
  result.plankDetails.mandatoryHolds = [
    {
      setId: 1,
      reason: "CONTINUITY_UNCERTAIN",
      evidence: {
        artifactKey: "SETS",
        selector: { set_id: 1, reference: "fixed" },
      },
    },
  ];
  const before = structuredClone(result),
    html = nextObservationSection(result);
  assert.equal((html.match(/aria-label="구간 1 확인 사항"/g) ?? []).length, 1);
  assert.equal((html.match(/aria-label="구간 2 확인 사항"/g) ?? []).length, 1);
  assert.equal(
    (
      html.match(
        /일부 구간에서는 플랭크 자세를 계속 유지했는지 확인하기 어려웠습니다/g,
      ) ?? []
    ).length,
    2,
  );
  assert.ok(!html.includes("근거:") && !html.includes("reference"));
  assert.deepEqual(result, before);
});

test("technical feedback and absent change timelines never enter normal report", () => {
  const result = structuredClone(completed);
  result.feedback.push(
    "모델 L: q 0.2, u 0.3, 6채널 20표본",
    "관절각 90도 사건 후보 3건",
  );
  const before = structuredClone(result),
    html = render(result);
  for (const text of [
    "모델 L",
    "6채널",
    "20표본",
    "사건 후보",
    "관절각",
    "수행 중 관측된 주요 변화와 시간 정보",
    "정렬 · 기준별 관측",
  ])
    assert.ok(!html.includes(text), text);
  assert.deepEqual(result, before);
});

test("interval observation cards use two desktop columns and one mobile column", async () => {
  const css = await readFile(
    new URL(
      "../src/components/analysis/PlankAnalysisReport.module.css",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(
    css,
    /\.observationGrid\s*\{[^}]*grid-template-columns:\s*repeat\(2,/,
  );
  assert.match(
    css,
    /@media\s*\(max-width:\s*680px\)\s*\{\s*\.observationGrid\s*\{\s*grid-template-columns:\s*1fr/,
  );
});

test("seconds truncate to one decimal without changing measurements or other units", () => {
  for (const [value, expected] of [
    [0, "0.0초"],
    [0.09, "0.0초"],
    [1, "1.0초"],
    [1.29, "1.2초"],
    [1.999, "1.9초"],
    [7.96, "7.9초"],
    [10.828667, "10.8초"],
    [1234.999, "1,234.9초"],
  ]) {
    const raw = { value };
    assert.equal(plankMeasurement(raw, "value"), expected);
    assert.equal(raw.value, value);
  }
  assert.equal(plankMeasurement({ value: 12.345 }, "value", "도"), "12.345도");
});

test("report truncates summary, segment and feedback seconds only at presentation", () => {
  const result = structuredClone(completed);
  result.plankDetails.durationSeconds = 10.9999;
  result.plankDetails.sets[0].continuity.observedSupportSeconds = 1.9999;
  result.feedback = [
    "관측 시간 2.999초, 시작 0.099초, 종료 9.999초를 확인했습니다.",
  ];
  const before = structuredClone(result),
    html = render(result);
  for (const text of ["10.9초", "1.9초", "2.9초", "0.0초", "9.9초"])
    assert.ok(html.includes(text), text);
  assert.ok(!/\d+\.\d{2,}초/.test(html));
  assert.deepEqual(result, before);
});

test("LEFT_CENSORED_CLIP explains the missing start and combines clip boundaries once", () => {
  const result = structuredClone(completed);
  result.plankDetails.sets = [];
  result.plankDetails.mandatoryHolds = [
    { reason: "LEFT_CENSORED_CLIP" },
    { reason: "LEFT_CENSORED_CLIP" },
  ];
  let html = nextObservationSection(result);
  assert.equal((html.match(/정확히 언제 시작했는지/g) ?? []).length, 1);
  assert.ok(html.includes("운동 시작 전부터 담아 주세요"));
  assert.ok(!html.includes("해석되지 않은 상태"));
  result.plankDetails.mandatoryHolds.push({ reason: "RIGHT_CENSORED_CLIP" });
  html = nextObservationSection(result);
  assert.equal((html.match(/정확히 언제 시작하고 끝냈는지/g) ?? []).length, 1);
  assert.ok(!html.includes("해석되지 않은 상태"));
});
