import assert from "node:assert/strict";
import { after, test } from "node:test";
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
  getComparisonSetup,
  ComparisonModeSelection,
  getReferenceAvailability,
} = await vite.ssrLoadModule("/src/pages/ComparePage.jsx");
const { comparisonOutcome, withSubmissionLock } = await vite.ssrLoadModule(
  "/src/services/comparisonOutcome.js",
);
const { analysisApi, precisionAnalysisApi } = await vite.ssrLoadModule(
  "/src/services/analyses.js",
);
const referenceId = "00000000-0000-4000-8000-000000000011";
const reference = {
  referenceId,
  exerciseId: "PLANK",
  processingStatus: "READY",
  publicationStatus: "PUBLISHED",
  hidden: false,
  priceKrw: 3000,
  accessMode: "PACKAGE_ONLY",
};
const state = (ref = reference, access = true) => ({
  referenceId,
  reference: ref,
  access,
  loading: false,
});
for (const mode of ["COMMON_COMPARISON", "PRECISION"])
  test(`PLANK ${mode}: explicit server grant and proper API selection`, () => {
    const setup = getComparisonSetup(state(), referenceId, mode);
    assert.equal(setup.usable, true);
    assert.equal(
      setup.api,
      mode === "PRECISION" ? precisionAnalysisApi : analysisApi,
    );
    assert.equal(
      getComparisonSetup(state(reference, false), referenceId, mode).usable,
      false,
    );
    assert.equal(
      getComparisonSetup(
        state({ ...reference, hidden: true }),
        referenceId,
        mode,
      ).usable,
      false,
    );
    assert.equal(
      getComparisonSetup(
        state({ ...reference, processingStatus: "FAILED" }),
        referenceId,
        mode,
      ).usable,
      false,
    );
    assert.equal(getComparisonSetup(state(), "other-id", mode).usable, false);
    assert.equal(
      getComparisonSetup({ ...state(), loading: true }, referenceId, mode)
        .usable,
      false,
    );
  });
test("PLANK alone exposes two modes, explanations and processing lock", () => {
  const render = (ref, mode = "COMMON_COMPARISON", processing = false) =>
    renderToStaticMarkup(
      createElement(ComparisonModeSelection, {
        reference: ref,
        mode,
        processing,
        onChange() {},
      }),
    );
  const html = render(reference);
  assert.equal((html.match(/<option/g) || []).length, 2);
  assert.match(html, /PLANK 정밀 분석/);
  assert.match(html, /종합 점수와 기존 점수형 피드백/);
  assert.match(render(reference, "PRECISION"), /종합 점수는 제공하지 않습니다/);
  assert.match(render(reference, "PRECISION", true), /disabled/);
  assert.equal(render({ ...reference, exerciseId: "SQUAT" }), "");
  assert.ok(
    !render({ ...reference, exerciseId: "PUSHUP" }).includes("<select"),
  );
  assert.match(
    getReferenceAvailability(reference, true, true),
    /종합 점수 없이/,
  );
});
test("both routes send same required referenceId and video with session auth header", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 202,
      json: async () => ({ analysisId: referenceId, status: "QUEUED" }),
    };
  });
  for (const mode of ["COMMON_COMPARISON", "PRECISION"]) {
    const video = new File(["mock video"], "plank.mp4", { type: "video/mp4" });
    await getComparisonSetup(state(), referenceId, mode).api.submit({
      referenceId,
      video,
    });
    const { url, options } = calls.at(-1);
    assert.equal(
      url,
      mode === "PRECISION" ? "/api/precision-analyses" : "/api/analyses",
    );
    assert.equal(options.body.get("referenceId"), referenceId);
    assert.equal(options.body.get("video").name, video.name);
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.headers["X-MotionBook-Auth"], "1");
  }
  assert.equal(calls.length, 2);
});
test("SQUAT precision and PUSHUP common routing stay unchanged", () => {
  for (const mode of ["COMMON_COMPARISON", "PRECISION"]) {
    const setup = getComparisonSetup(
      state({ ...reference, exerciseId: "SQUAT" }),
      referenceId,
      mode,
    );
    assert.equal(setup.api, precisionAnalysisApi);
    assert.equal(setup.usable, true);
  }
  assert.equal(
    getComparisonSetup(
      state({ ...reference, exerciseId: "PUSHUP" }),
      referenceId,
      "COMMON_COMPARISON",
    ).api,
    analysisApi,
  );
  assert.equal(
    getComparisonSetup(
      state({ ...reference, exerciseId: "PUSHUP" }),
      referenceId,
      "PRECISION",
    ).usable,
    false,
  );
});
test("duplicate requests while a submission is in flight execute only once; failure unlocks", async () => {
  const lock = { current: false };
  let release,
    calls = 0;
  const operation = () => {
    calls++;
    return new Promise((resolve) => {
      release = resolve;
    });
  };
  const first = withSubmissionLock(lock, operation);
  await withSubmissionLock(lock, operation);
  assert.equal(calls, 1);
  assert.equal(lock.current, true);
  release("done");
  assert.equal(await first, "done");
  assert.equal(lock.current, false);
  await assert.rejects(
    withSubmissionLock(lock, async () => {
      throw new Error("upload failed");
    }),
    /upload failed/,
  );
  assert.equal(lock.current, false);
});
const sample = JSON.parse(
  await readFile(
    new URL(
      "./fixtures/plank-report/final/observation-insufficient.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const { jobStatus, ...result } = sample;
const status = { analysisId: sample.analysisId, status: jobStatus };
test("completed scored/observation receipts navigate to existing report route without another submission", async () => {
  assert.deepEqual(
    await comparisonOutcome(
      sample.analysisId,
      { ...status, status: "COMPLETED" },
      {
        api: {
          result() {
            throw new Error("unused");
          },
        },
      },
    ),
    { path: "/report?analysisId=" + sample.analysisId },
  );
});
test("NOT_COMPARABLE navigation requires actual observation identity and a valid null-score result", async () => {
  const outcome = await comparisonOutcome(sample.analysisId, status, {
    api: { result: async () => result },
  });
  assert.ok(outcome.path);
  assert.equal(outcome.error, undefined);
  for (const patch of [
    { exerciseId: "SQUAT" },
    { resultKind: "SCORED" },
    { analysisMode: "COMMON_COMPARISON" },
    { score: 0 },
    { resultSchemaVersion: 999 },
  ]) {
    const value = await comparisonOutcome(sample.analysisId, status, {
      api: { result: async () => ({ ...result, ...patch }) },
    });
    assert.ok(value.notice);
    assert.equal(value.path, undefined);
    assert.equal(value.error, undefined);
  }
});
test("pre-backend 409 and unavailable 404 remain NOT_COMPARABLE notices", async () => {
  for (const code of [409, 404]) {
    const outcome = await comparisonOutcome(sample.analysisId, status, {
      api: {
        result: async () => {
          throw Object.assign(new Error("not available"), { status: code });
        },
      },
    });
    assert.ok(outcome.notice);
    assert.equal(outcome.error, undefined);
  }
});
test("FAILED is a failure; waiting states never navigate", async () => {
  assert.deepEqual(
    await comparisonOutcome(sample.analysisId, {
      ...status,
      status: "FAILED",
      errorMessage: "실행 시간 초과",
    }),
    { error: "실행 시간 초과" },
  );
  for (const value of ["QUEUED", "EXTRACTING", "COMPARING"])
    assert.deepEqual(
      await comparisonOutcome(sample.analysisId, { ...status, status: value }),
      {},
    );
});
test("status and result ID mismatch, authentication failure and network errors never imply completion", async () => {
  await assert.rejects(comparisonOutcome("other", status), /식별자/);
  await assert.rejects(
    comparisonOutcome(sample.analysisId, status, {
      api: { result: async () => ({ ...result, analysisId: "other" }) },
    }),
    /식별자/,
  );
  for (const code of [401, 403, 503])
    await assert.rejects(
      comparisonOutcome(sample.analysisId, status, {
        api: {
          result: async () => {
            throw Object.assign(new Error("request failed"), { status: code });
          },
        },
      }),
      (e) => e.status === code,
    );
});
