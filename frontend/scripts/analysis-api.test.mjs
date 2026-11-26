import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
});
const originalFetch = globalThis.fetch;
const calls = [];

try {
  const { analysisApi, precisionAnalysisApi, studioModelApi } = await vite.ssrLoadModule(
    "/src/services/analyses.js",
  );
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return new Response(
      JSON.stringify({
        analysisId: "00000000-0000-4000-8000-000000000011",
        status: "QUEUED",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
  const referenceId = "00000000-0000-4000-8000-000000000012";
  const video = new Blob(["test-video"], { type: "video/mp4" });

  await analysisApi.submit({ referenceId, video });
  assert.equal(calls[0].url, "/api/analyses");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.body.get("referenceId"), referenceId);
  assert.equal(calls[0].options.body.get("video").size, video.size);
  assert.equal(calls[0].options.headers["Content-Type"], undefined);

  await precisionAnalysisApi.submit({ referenceId, video });
  assert.equal(calls[1].url, "/api/precision-analyses");
  assert.equal(calls[1].options.method, "POST");

  await analysisApi.status("analysis-1");
  await analysisApi.result("analysis-1");
  await analysisApi.details("analysis-1");
  assert.deepEqual(
    calls.slice(2).map(({ url }) => url),
    [
      "/api/analyses/analysis-1/status",
      "/api/analyses/analysis-1/result",
      "/api/analyses/analysis-1/details",
    ],
  );
  assert.ok(calls.slice(2).every(({ options }) => options.method === "GET"));

  await studioModelApi.submit({ exerciseId: "PUSHUP", video });
  assert.equal(calls[5].url, "/api/studio/model-analyses");
  await studioModelApi.status("studio-1");
  assert.equal(calls[6].url, "/api/studio/model-analyses/studio-1/status");
  assert.equal(calls[6].options.method, "GET");
  console.log("PASS: 공통 분석 접수, 정밀 분석 접수 및 공용 결과 조회 계약");
} finally {
  globalThis.fetch = originalFetch;
  await vite.close();
}
