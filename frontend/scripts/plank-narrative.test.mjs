import assert from "node:assert/strict";
import { after, test } from "node:test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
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
const { default: Report, PlankReportContent } = await vite.ssrLoadModule(
  "/src/components/analysis/PlankAnalysisReport.jsx",
);
const {
  validateNarrativeSummary,
  validateNarrativeDetail,
  buildNarrativeModel,
  narrativeText,
  readNarrative,
  createNarrativeSession,
} = await vite.ssrLoadModule("/src/services/plankNarrative.js");
const { buildPlankUserReport } = await vite.ssrLoadModule(
  "/src/services/plankUserReport.js",
);
const cases = {};
for (const name of [
  "completed",
  "reference",
  "reference-withheld",
  "not-comparable",
  "response-only",
]) {
  cases[name] = Object.fromEntries(
    await Promise.all(
      ["result", "summary", "detail"].map(async (view) => [
        view,
        JSON.parse(
          await readFile(
            new URL(
              `./fixtures/plank-narrative/${name}/${view}.json.fixture`,
              import.meta.url,
            ),
            "utf8",
          ),
        ),
      ]),
    ),
  );
}
const publicResult = ({ jobStatus, ...result }) => result;
const render = (sample, summary = sample.summary, detail = sample.detail) =>
  renderToStaticMarkup(
    createElement(PlankReportContent, {
      result: publicResult(sample.result),
      status: sample.result.jobStatus,
      narrativeState: { summary, detail },
    }),
  );

test("all handoff JSON bytes match their original SHA-256 manifest", async () => {
  const manifest = JSON.parse(
    await readFile(
      new URL("./fixtures/plank-narrative/manifest.json", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(manifest.length, 16);
  for (const row of manifest) {
    const bytes = await readFile(
      new URL("./fixtures/plank-narrative/" + row.fixture, import.meta.url),
    );
    assert.equal(createHash("sha256").update(bytes).digest("hex"), row.sha256);
  }
});

test("NOT_COMPARABLE repeats its generic hold once without deleting other reasons", () => {
  const html = render(cases["not-comparable"]);
  assert.equal(html.split("영상만으로는 정확히 알기 어려워요.").length - 1, 1);
  assert.match(html, /운동을 하지 않았거나 자세가 나빴다는 뜻은 아니에요/);
});

test("repeated boundary notices display once and retain all explanation and evidence links", () => {
  const html = render(cases.reference);
  assert.doesNotMatch(html, /영상의 시작이나 끝이 잘려/);
  assert.equal(
    html.split("이 변화의 전후를 충분히 확인하지 못했어요.").length - 1,
    1,
  );
  const model = buildPlankUserReport(
    cases.reference.result,
    "COMPLETED",
    cases.reference.summary,
    cases.reference.detail,
  );
  for (const row of model.changes.filter((x) => x.observationLimit)) {
    assert.ok(html.includes(row.id));
    for (const id of row.evidenceIds) assert.ok(html.includes(id));
  }
  assert.equal(
    model.source.detail.detail.preservedHolds.length,
    cases.reference.detail.detail.preservedHolds.length,
  );
});

for (const [name, sample] of Object.entries(cases)) {
  test(`${name}: real summary/detail identity, status, null score and report remain valid`, () => {
    const before = structuredClone(sample),
      result = publicResult(sample.result);
    assert.equal(result.score, null);
    assert.ok(validateNarrativeSummary(sample.summary, result));
    assert.ok(validateNarrativeDetail(sample.detail, sample.summary));
    const html = render(sample);
    assert.match(html, /내 플랭크 결과/);
    assert.match(html, /실제 운동한 전체 시간과는 다를 수 있어요/);
    assert.ok(!/\d+\.\d{2,}초/.test(html));
    assert.ok(!html.includes("종합 점수") && !html.includes("0점"));
    assert.match(html, /내 운동 자세 자세히 보기/);
    assert.deepEqual(sample, before);
  });
}

test("overview null is valid for NOT_COMPARABLE without invented summary or score", () => {
  const sample = cases["not-comparable"],
    html = render(sample);
  assert.equal(sample.summary.summary.overview.ko, null);
  assert.match(html, /영상 확인이 어려워요/);
  assert.match(html, /몸이 가려지거나 화면 밖으로 나간 부분이 있는지/);
  assert.ok(!html.includes(">null<") && !html.includes("0점"));
});

test("expert not requested, partial reference and withheld comparison stay distinct", () => {
  const alone = render(cases.completed),
    reference = render(cases.reference),
    withheld = render(cases["reference-withheld"]);
  assert.match(alone, /전문가 영상과는 비교하지 않았어요/);
  assert.match(reference, /확인할 수 있는 모습만 전문가의 자세와 비교했어요/);
  assert.match(withheld, /전문가의 자세와는 정확히 비교하기 어려웠어요/);
  assert.match(withheld, /자세 유지/);
});

test("DISPLAY owns one body; REFERENCE and duplicate feedback preserve canonical ID links", () => {
  const model = buildNarrativeModel(cases.completed.summary),
    groups = model.groups;
  for (const axis of Object.values(model.axes))
    for (const group of axis.references) assert.ok(groups.includes(group));
  for (const group of groups)
    for (const id of group.ids) assert.equal(model.byId.get(id), group);
  const keys = groups.map((g) =>
    JSON.stringify([g.text, g.item.type, [...g.item.referenceBases].sort()]),
  );
  assert.equal(new Set(keys).size, keys.length);
  const html = render(cases.completed);
  const anchorIds = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(anchorIds).size, anchorIds.length);
  assert.ok(!html.includes("관련 설명 보기"));
  assert.ok(
    buildPlankUserReport(
      cases.completed.result,
      "COMPLETED",
      cases.completed.summary,
      cases.completed.detail,
    ).source.evidenceIds.length > 0,
  );
});

test("preserved hold and feedback source IDs point to real evidence, including response-only", () => {
  for (const sample of Object.values(cases)) {
    const model = buildNarrativeModel(sample.summary),
      detail = sample.detail.detail;
    for (const hold of detail.preservedHolds)
      assert.ok(detail.evidence[hold.evidenceId]);
    for (const check of model.checks) {
      for (const id of check.evidenceIds) assert.ok(detail.evidence[id]);
      for (const index of check.indexes) {
        for (const original of detail.performanceNarrative.detail
          .feedbackSourceIndexesByDisplayIndex[index] ?? [])
          assert.ok(detail.nextAttemptChecks[original]);
      }
    }
  }
  assert.match(
    render(cases["response-only"]),
    /자세한 영상 자료가 없어 저장된 결과/,
  );
});

test("summary identity/schema/kind/score errors never replace the existing report", () => {
  const sample = cases.completed,
    result = publicResult(sample.result);
  for (const patch of [
    { analysisId: "other" },
    { algorithmVersion: "other" },
    { resultSha256: null },
    { schema: "unknown.v9" },
  ])
    assert.equal(
      validateNarrativeSummary({ ...sample.summary, ...patch }, result),
      false,
    );
  for (const patch of [
    { score: 0 },
    { exerciseId: "SQUAT" },
    { analysisMode: "COMMON_COMPARISON" },
    { resultKind: "SCORED" },
  ])
    assert.equal(
      validateNarrativeSummary(sample.summary, { ...result, ...patch }),
      false,
    );
  const html = render(sample, { ...sample.summary, analysisId: "other" });
  assert.match(html, /자세 유지/);
  assert.ok(!html.includes('aria-label="PLANK 수행 설명"'));
});

test("detail mismatch rejects ID/version/hash/schema/evidence changes and never mixes text", () => {
  const sample = cases.completed;
  for (const key of [
    "analysisId",
    "algorithmVersion",
    "resultSha256",
    "schema",
    "status",
  ])
    assert.equal(
      validateNarrativeDetail(
        { ...sample.detail, [key]: "other" },
        sample.summary,
      ),
      false,
    );
  const changed = structuredClone(sample.detail);
  changed.detail.explanations[0].presentation.ko = "FORBIDDEN FOREIGN DETAIL";
  changed.resultSha256 = "a".repeat(64);
  const html = render(sample, sample.summary, changed);
  assert.ok(!html.includes("FORBIDDEN FOREIGN DETAIL"));
  assert.match(html, /같은 운동의 설명인지 확인하지 못했어요/);
});

test("dangling explanation/evidence references are rejected without fabricating data", () => {
  const summary = structuredClone(cases.completed.summary);
  summary.summary.axisPlacements.continuity.push({
    itemId: "ex-missing",
    mode: "DISPLAY",
  });
  assert.equal(
    validateNarrativeSummary(summary, cases.completed.result),
    false,
  );
  const detail = structuredClone(cases.completed.detail);
  detail.detail.explanations[0].evidenceIds.push("ev-missing");
  assert.equal(validateNarrativeDetail(detail, cases.completed.summary), false);
});

test("seconds and ranges truncate to one decimal while source prose remains intact", () => {
  const original = "0.32~1.36초, 7.999초, 0초, 1,234.999초";
  assert.equal(narrativeText(original), "0.3~1.3초, 7.9초, 0.0초, 1,234.9초");
  assert.equal(original, "0.32~1.36초, 7.999초, 0초, 1,234.999초");
  assert.equal(narrativeText("/home/private/input.mp4"), null);
});

for (const state of ["PENDING", "ABSENT", "FAILED", "NETWORK_ERROR"])
  test(`${state}: existing report and mandatory holds remain visible`, () => {
    const html = render(cases.completed, { status: state }, null);
    assert.match(html, /자세 유지/);
    assert.match(
      html,
      /영상만으로는 정확히 알기 어려워요|영상만으로는 정확히 알 수 없는|알기 어려워요/,
    );
    assert.ok(!html.includes('aria-label="PLANK 수행 설명"'));
  });

test("no provisional API or production mock fallback; owner required before any read", async () => {
  let calls = 0;
  const source = {
      read() {
        calls++;
        return cases.completed.summary;
      },
    },
    result = publicResult(cases.completed.result);
  assert.deepEqual(
    await readNarrative(null, "summary", { memberId: "a", result }),
    { status: "ABSENT" },
  );
  assert.deepEqual(
    await readNarrative(source, "summary", { memberId: null, result }),
    { status: "ABSENT" },
  );
  assert.deepEqual(
    await readNarrative(source, "summary", {
      memberId: "a",
      result: { ...result, analysisMode: "COMMON_COMPARISON" },
    }),
    { status: "ABSENT" },
  );
  assert.equal(calls, 0);
  const html = renderToStaticMarkup(
    createElement(Report, { result, status: "COMPLETED", memberId: "a" }),
  );
  assert.ok(!html.includes("수행 과정 요약"));
});

test("late member/analysis responses are aborted; new owner identity is validated independently", async () => {
  const result = publicResult(cases.completed.result);
  let finish;
  const source = {
    read: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  };
  const controller = new AbortController();
  const old = readNarrative(
    source,
    "summary",
    { result, memberId: "old-member" },
    null,
    controller.signal,
  );
  controller.abort();
  finish(cases.completed.summary);
  await assert.rejects(old, { name: "AbortError" });
  const incoming = await readNarrative(
    { read: async () => cases.completed.summary },
    "summary",
    {
      result: { ...result, analysisId: "other-analysis" },
      memberId: "new-member",
    },
  );
  assert.equal(incoming.status, "MISMATCH");
});

test("network errors and detail failures propagate separately from analysis status", async () => {
  const context = {
    result: publicResult(cases.completed.result),
    memberId: "a",
  };
  await assert.rejects(
    readNarrative(
      {
        read: async () => {
          throw new Error("offline");
        },
      },
      "summary",
      context,
    ),
    /offline/,
  );
  for (const status of ["PENDING", "ABSENT", "FAILED"])
    assert.deepEqual(
      await readNarrative(
        { read: async () => ({ status }) },
        "detail",
        context,
        cases.completed.summary,
      ),
      { status },
    );
});

test("owner store switches reset summary/detail and ignore late previous-owner responses", async () => {
  let finish;
  const old = createNarrativeSession({
    result: publicResult(cases.completed.result),
    memberId: "old",
    source: {
      read: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    },
  });
  const pending = old.start();
  old.dispose();
  const next = createNarrativeSession({
    result: publicResult(cases.reference.result),
    memberId: "new",
    source: { read: async ({ view }) => cases.reference[view] },
  });
  assert.equal(next.getSnapshot().summary.status, "PENDING");
  assert.equal(next.getSnapshot().detail, null);
  await next.start();
  finish(cases.completed.summary);
  await pending;
  assert.equal(old.getSnapshot().summary.status, "PENDING");
  assert.equal(
    next.getSnapshot().summary.analysisId,
    cases.reference.result.analysisId,
  );
  assert.equal(next.getSnapshot().detail, null);
  next.dispose();
});

test("mismatched detail drops the pair and requests a new summary exactly once", async () => {
  let summaries = 0;
  const source = {
    read: async ({ view }) => {
      if (view === "summary") {
        summaries++;
        return cases.completed.summary;
      }
      return { ...cases.completed.detail, resultSha256: "a".repeat(64) };
    },
  };
  const session = createNarrativeSession({
    result: publicResult(cases.completed.result),
    memberId: "a",
    source,
  });
  await session.start();
  await session.loadDetail();
  assert.equal(summaries, 2);
  assert.equal(session.getSnapshot().summary.status, "READY");
  assert.equal(session.getSnapshot().detail, null);
  assert.equal(session.getSnapshot().notice.status, "MISMATCH");
  session.dispose();
});

test("aborting a detail request on refresh prevents stale evidence from reappearing", async () => {
  let finish;
  const session = createNarrativeSession({
    result: publicResult(cases.completed.result),
    memberId: "a",
    source: {
      read: ({ view }) =>
        view === "summary"
          ? Promise.resolve(cases.completed.summary)
          : new Promise((resolve) => {
              finish = resolve;
            }),
    },
  });
  await session.start();
  const oldDetail = session.loadDetail();
  await session.refresh();
  finish(cases.completed.detail);
  await oldDetail;
  assert.equal(session.getSnapshot().detail, null);
  assert.equal(session.getSnapshot().summary.status, "READY");
  session.dispose();
});

test("incomplete detailed holds are rejected rather than crashing the report", () => {
  const detail = structuredClone(cases.completed.detail);
  delete detail.detail.preservedHolds;
  assert.equal(validateNarrativeDetail(detail, cases.completed.summary), false);
  assert.ok(
    !render(cases.completed, cases.completed.summary, detail).includes(
      "undefined.length",
    ),
  );
});

test("four presentation areas hide raw developer data while preserving holds internally", () => {
  const sample = cases.reference,
    html = render(sample),
    model = buildPlankUserReport(
      sample.result,
      "COMPLETED",
      sample.summary,
      sample.detail,
    );
  for (const name of ["자세 유지", "운동 자세", "다음 운동 안내"])
    assert.equal(html.split(`aria-label="${name}"`).length - 1, 1);
  assert.ok(
    !html.includes("IDENTITY_WITHHELD") && !html.includes("HELD_DEPENDENCY"),
  );
  assert.equal(
    model.source.detail.detail.preservedHolds.length,
    sample.detail.detail.preservedHolds.length,
  );
  assert.ok(model.uncertainties.length > 0);
});

for (const [name, sample] of Object.entries(cases))
  test(`${name}: final four areas preserve distinct explanation IDs and time evidence`, () => {
    const html = render(sample);
    for (const title of [
      "자세 유지",
      "운동 자세",
      "다음 운동에서는 이렇게 해보세요",
      "내 운동 자세 자세히 보기",
    ])
      assert.ok(html.includes(title));
    assert.equal((html.match(/<details/g) ?? []).length, 1);
    assert.doesNotMatch(
      html,
      /<details[^>]*\bopen|>몸의 자세<|>자세 흔들림<|>자세 되돌리기</,
    );
    const ids = [...html.matchAll(/data-explanation-id="([^"]+)"/g)].map(
      (x) => x[1],
    );
    assert.equal(new Set(ids).size, ids.length);
    const model = buildPlankUserReport(
      sample.result,
      sample.result.jobStatus,
      sample.summary,
      sample.detail,
    );
    for (const row of model.changes) assert.ok(ids.includes(row.id));
    assert.equal(sample.result.score, null);
    assert.match(html, /구간 수는 실제 운동 세트 수가 아니에요/);
    assert.match(
      html,
      /자세가 잘 보이지 않았다고[\s\S]*운동을 끝냈다는 뜻도 아니에요/,
    );
  });

test("failed or pending analysis and unsupported result schema never request narrative data", async () => {
  let calls = 0;
  const source = {
    read: async () => {
      calls++;
      return cases.completed.summary;
    },
  };
  for (const status of ["FAILED", "QUEUED", "EXTRACTING"]) {
    const session = createNarrativeSession({
      result: publicResult(cases.completed.result),
      status,
      memberId: "a",
      source,
    });
    await session.start();
    assert.equal(session.getSnapshot().summary, null);
    session.dispose();
  }
  assert.deepEqual(
    await readNarrative(source, "summary", {
      result: {
        ...publicResult(cases.completed.result),
        resultSchemaVersion: 9,
      },
      memberId: "a",
    }),
    { status: "ABSENT" },
  );
  assert.equal(calls, 0);
});
