import assert from "node:assert/strict";
import { after, test } from "node:test";
import { readFile } from "node:fs/promises";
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
  logLevel: "error",
});
after(() => vite.close());
const load = (path) => vite.ssrLoadModule("/src/" + path);
const { loadAnalysisReport } = await load("services/loadAnalysisReport.js");
const { validateReportResult } = await load("services/analysisReport.js");
const { canOpenAnalysisReport, isPlankObservation } = await load(
  "services/analysisHistory.js",
);
const { diarySummary, hasDiaryScore } = await load("services/motionDiary.js");
const { analysisActivity } = await load("services/mypageActivity.js");
const { adaptPlankReport } = await load("services/plankReportAdapter.js");
const { default: Report } = await load(
  "components/analysis/PlankAnalysisReport.jsx",
);
const { AnalysisHistoryView } = await load(
  "components/analysis/AnalysisHistorySection.jsx",
);
const { MyPageActivityView } = await load("pages/MyPageActivity.jsx");
const { ReportStatusNotice, ReportResultError } = await load(
  "pages/LiveAnalysisReport.jsx",
);
const { availablePlankArtifacts, fetchPlankArtifact } = await load(
  "services/plankArtifacts.js",
);
const { default: Artifacts } = await load(
  "components/analysis/PlankReportArtifacts.jsx",
);
const fixture = async (name) =>
  JSON.parse(
    await readFile(
      new URL(`./fixtures/plank-report/${name}.json`, import.meta.url),
      "utf8",
    ),
  );
const samples = {};
for (const name of [
  "user-only",
  "shared-storage",
  "unsuitable-reference",
  "observation-insufficient",
])
  samples[name] = await fixture("final/" + name);
const failed = await fixture("analysis-failure");
const publicResult = (sample) => {
  const { jobStatus, ...result } = structuredClone(sample);
  return result;
};
const shared = samples["shared-storage"],
  id = shared.analysisId;
const statusOf = (sample) => ({
  analysisId: sample.analysisId,
  status: sample.jobStatus,
});
const mock = (sample, patch = {}) => ({
  result: async () => publicResult(sample),
  status: async () => statusOf(sample),
  ...patch,
});
const render = (Component, props) =>
  renderToStaticMarkup(createElement(Component, props));
const record = (sample) => ({
  ...publicResult(sample),
  status: sample.jobStatus,
  createdAt: "2026-12-01T01:00:00Z",
  finishedAt: "2026-12-01T01:01:00Z",
});
for (const [name, sample] of Object.entries(samples))
  test(`public status/result integration: ${name}`, async () => {
    const before = structuredClone(sample),
      data = await loadAnalysisReport(sample.analysisId, { api: mock(sample) });
    assert.equal(data.statusInfo.status, sample.jobStatus);
    assert.equal(data.result.score, null);
    assert.equal("jobStatus" in data.result, false);
    assert.ok(
      validateReportResult(
        data.result,
        sample.analysisId,
        data.statusInfo.status,
      ),
    );
    const html = render(Report, {
      result: data.result,
      status: data.statusInfo.status,
    });
    assert.ok(html.includes("플랭크 운동 분석 결과"));
    assert.ok(!html.includes("0점"));
    assert.deepEqual(sample, before);
  });
test("public status is required; internal jobStatus cannot authorize a report", () => {
  assert.equal(adaptPlankReport(shared).valid, false);
  assert.equal(validateReportResult(shared, id), false);
  assert.equal(adaptPlankReport(shared, "COMPLETED").valid, true);
});
test("schema, explicit null and three-part identity validation", () => {
  const result = publicResult(shared);
  for (const patch of [
    { resultSchemaVersion: 2 },
    { score: 0 },
    { score: undefined },
    { exerciseId: "SQUAT" },
    { analysisMode: "COMMON_COMPARISON" },
    { resultKind: "SCORED" },
  ])
    assert.equal(
      validateReportResult({ ...result, ...patch }, id, "COMPLETED"),
      false,
    );
  assert.equal(validateReportResult(result, "wrong-id", "COMPLETED"), false);
});
test("empty observation feedback is not mistaken for a scored validation failure", () =>
  assert.equal(
    validateReportResult(
      { ...publicResult(shared), feedback: [] },
      id,
      "COMPLETED",
    ),
    true,
  ));
test("result ID mismatch is rejected before a status lookup", async () => {
  let reads = 0;
  await assert.rejects(
    loadAnalysisReport("wrong-id", {
      api: mock(shared, {
        status: async () => {
          reads++;
          return statusOf(shared);
        },
      }),
    }),
    /invalid-result/,
  );
  assert.equal(reads, 0);
});
test("status ID mismatch and unknown status are rejected", async () => {
  for (const patch of [
    { analysisId: "other", status: "COMPLETED" },
    { analysisId: id, status: "UNKNOWN" },
  ])
    await assert.rejects(
      loadAnalysisReport(id, {
        api: mock(shared, { status: async () => patch }),
      }),
      (e) => e.source === "status",
    );
});
test("status lookup failure is distinct from result lookup failure", async () => {
  await assert.rejects(
    loadAnalysisReport(id, {
      api: mock(shared, {
        status: async () => {
          throw Object.assign(new Error("offline"), { status: 503 });
        },
      }),
    }),
    (e) => e.source === "status" && e.status === 503,
  );
  await assert.rejects(
    loadAnalysisReport(id, {
      api: mock(shared, {
        result: async () => {
          throw Object.assign(new Error("forbidden"), { status: 403 });
        },
      }),
    }),
    (e) => e.source === "result" && e.status === 403,
  );
  assert.match(
    render(ReportResultError, { error: { status: 503, source: "status" } }),
    /분석 상태 조회 오류/,
  );
});
test("pre-backend NOT_COMPARABLE 409 remains a withheld report, not FAILED", async () => {
  const sample = samples["observation-insufficient"];
  const data = await loadAnalysisReport(sample.analysisId, {
    api: mock(sample, {
      result: async () => {
        throw Object.assign(new Error("not completed"), { status: 409 });
      },
    }),
  });
  assert.equal(data.result, null);
  assert.equal(data.unavailable, true);
  assert.equal(data.statusInfo.status, "NOT_COMPARABLE");
  const html = render(ReportStatusNotice, data);
  assert.ok(html.includes("상세 보고서를 조회할 수 없습니다"));
  assert.ok(!html.includes('role="alert"'));
});
test("actual failed job uses public status error without inventing a result", async () => {
  const state = {
    ...statusOf(failed),
    errorCode: "ANALYSIS_TIMEOUT",
    errorMessage: "분석 제한 시간을 초과했습니다.",
  };
  const data = await loadAnalysisReport(failed.analysisId, {
    api: mock(failed, {
      result: async () => {
        throw Object.assign(new Error("not completed"), { status: 409 });
      },
      status: async () => state,
    }),
  });
  assert.equal(data.result, null);
  const html = render(ReportStatusNotice, data);
  assert.match(html, /role="alert"/);
  assert.match(html, /분석 제한 시간을 초과했습니다/);
});
test("pending status does not render an already fetched observation as completed", async () => {
  const data = await loadAnalysisReport(id, {
    api: mock(shared, {
      status: async () => ({ analysisId: id, status: "EXTRACTING" }),
    }),
  });
  assert.equal(data.result, null);
  assert.match(render(ReportStatusNotice, data), /분석을 진행/);
});
test("COMPLETED with a result 409 remains a result retrieval error", async () => {
  await assert.rejects(
    loadAnalysisReport(id, {
      api: mock(shared, {
        result: async () => {
          throw Object.assign(new Error("conflict"), { status: 409 });
        },
      }),
    }),
    (e) => e.source === "result" && e.status === 409,
  );
});
for (const exerciseId of ["SQUAT", "PUSHUP", "PLANK"])
  test(`legacy scored result preserved: ${exerciseId}`, async () => {
    const result = {
      analysisId: id,
      exerciseId,
      analysisMode: "COMMON_COMPARISON",
      score: 83.123,
      feedback: ["기존 피드백"],
    };
    let reads = 0;
    const data = await loadAnalysisReport(id, {
      api: {
        result: async () => result,
        status: async () => {
          reads++;
          throw new Error("must not be called");
        },
      },
    });
    assert.equal(data.result, result);
    assert.equal(reads, 0);
    assert.ok(canOpenAnalysisReport({ ...result, status: "COMPLETED" }));
  });
test("precision squat result and Studio MODEL_INFERENCE keep existing no-status read", async () => {
  for (const result of [
    {
      analysisId: id,
      exerciseId: "SQUAT",
      analysisMode: "PRECISION",
      score: 90,
      feedback: ["자세 확인"],
    },
    {
      analysisId: id,
      exerciseId: "PUSHUP",
      analysisMode: "MODEL_INFERENCE",
      modelFamily: "XGBOOST",
      modelVersion: "v1",
      predictedLabel: "NORMAL",
      confidence: 0.9,
      poseQuality: 0.8,
      feedback: ["기존 모델 결과"],
    },
  ]) {
    const data = await loadAnalysisReport(id, {
      api: {
        result: async () => result,
        status: async () => {
          throw new Error("must not query member status");
        },
      },
    });
    assert.equal(data.result, result);
  }
});
test("observation reports accessible only with matching tuple, explicit null, terminal report state", () => {
  for (const status of ["COMPLETED", "NOT_COMPARABLE"])
    assert.ok(canOpenAnalysisReport({ ...record(shared), status }));
  for (const status of ["FAILED", "QUEUED", "EXTRACTING"])
    assert.equal(canOpenAnalysisReport({ ...record(shared), status }), false);
  assert.equal(canOpenAnalysisReport({ ...record(shared), score: 90 }), false);
  assert.equal(
    isPlankObservation({
      ...record(shared),
      analysisMode: "COMMON_COMPARISON",
    }),
    false,
  );
});
test("diary excludes observation from score selection even when malformed numeric score arrives", () => {
  const scored = { ...record(shared), resultKind: "SCORED", score: 82 };
  const records = [
    record(shared),
    { ...record(shared), score: 99 },
    scored,
    record(samples["observation-insufficient"]),
  ];
  assert.equal(hasDiaryScore(records[1]), false);
  assert.equal(diarySummary(records).latest, scored);
  assert.equal(diarySummary(records).previous, null);
  const activity = analysisActivity({
    items: records,
    page: 0,
    hasMore: false,
  });
  assert.equal(activity.scored, scored);
  assert.equal(activity.notComparable, 1);
  assert.equal(activity.failed, 0);
});
test("history and mypage render scoreless observation detail links", () => {
  const items = [record(shared), record(samples["observation-insufficient"])],
    data = { items, page: 0, size: 20, hasMore: false };
  for (const [Component, props] of [
    [AnalysisHistoryView, { data }],
    [MyPageActivityView, { analysis: { data }, purchases: { data: [] } }],
  ]) {
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(Component, props)),
    );
    assert.equal((html.match(/결과 보기/g) || []).length, 2);
    assert.match(html, /관측형/);
  }
});
test("optional artifacts absent never invalidate a report", () => {
  const data = { ...publicResult(shared), artifacts: [] };
  assert.ok(validateReportResult(data, id, "COMPLETED"));
  assert.equal(render(Artifacts, { analysisId: id, artifacts: [] }), "");
  assert.deepEqual(availablePlankArtifacts([{ key: "UNREGISTERED" }]), []);
});
test("artifact download uses registered route and reports fetch failure", async () => {
  const original = globalThis.fetch;
  try {
    let url;
    globalThis.fetch = async (input) => {
      url = input;
      return { ok: true, blob: async () => new Blob(["csv"]) };
    };
    assert.equal((await fetchPlankArtifact(id, "SETS")).size, 3);
    assert.ok(url.endsWith(`/analyses/${id}/artifacts/SETS`));
    globalThis.fetch = async () => ({ ok: false, status: 404 });
    await assert.rejects(fetchPlankArtifact(id, "SETS"), /내려받지 못했습니다/);
    await assert.rejects(fetchPlankArtifact(id, "UNKNOWN"), /지원하지 않는/);
  } finally {
    globalThis.fetch = original;
  }
});
