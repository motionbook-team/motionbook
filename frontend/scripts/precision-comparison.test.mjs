import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";

test("정밀 스쿼트 화면과 기존 API 계약", async (t) => {
  const vite = await createServer({
    configFile: false,
    oxc: { jsx: { runtime: "automatic" } },
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: "custom",
  });
  try {
    const { default: Page, isUsablePrecisionReference: usable } =
      await vite.ssrLoadModule("/src/pages/ComparePage.jsx");
    const { analysisApi, precisionAnalysisApi } = await vite.ssrLoadModule(
      "/src/services/analyses.js",
    );
    const { isAnalysisTerminal } = await vite.ssrLoadModule(
      "/src/services/analysisStatuses.js",
    );
    const referenceId = "00000000-0000-4000-8000-000000000012";
    const ref = {
      referenceId,
      exerciseId: "SQUAT",
      processingStatus: "READY",
      hidden: false,
      priceKrw: 0,
    };
    assert.equal(usable(ref), true);
    for (const change of [
      { exerciseId: "PUSHUP" },
      { processingStatus: "PROCESSING" },
      { hidden: true },
      { priceKrw: 5000 },
      { referenceId: null },
    ])
      assert.equal(usable({ ...ref, ...change }), false);
    assert.equal(usable(null), false);
    // An explicit server decision takes precedence over price or access mode.
    for (const accessMode of ["INDIVIDUAL", "PACKAGE_ONLY", "BOTH"]) {
      const purchased = { ...ref, accessMode, priceKrw: 30000 };
      assert.equal(usable(purchased, true), true, accessMode);
      assert.equal(usable(purchased, false), false, accessMode);
      assert.equal(usable(purchased), false, accessMode);
      for (const change of [
        { exerciseId: "PUSHUP" },
        { exerciseId: null },
        { processingStatus: "PROCESSING" },
        { hidden: true },
      ])
        assert.equal(usable({ ...purchased, ...change }, true), false);
    }
    assert.equal(usable({ ...ref, accessMode: "FREE" }, true), true);
    assert.equal(usable({ ...ref, accessMode: "FREE" }, false), false);
    assert.equal(usable(null, true), false);
    const render = (url) =>
      renderToStaticMarkup(
        createElement(
          MemoryRouter,
          { initialEntries: [url] },
          createElement(Page),
        ),
      );
    assert.match(render("/compare"), /<h1>전문가 영상과 내 동작 비교<\/h1>/);
    const html = render(`/compare?referenceId=${referenceId}&mode=PRECISION`);
    assert.match(html, /<h1>정밀 스쿼트 자세 분석<\/h1>/);
    assert.match(html, /기준 프로필이 준비되지 않은 영상/);
    assert.match(html, /type="submit"[^>]*disabled/);
    const calls = [];
    let status = 202;
    const receipt = { analysisId: referenceId, status: "QUEUED" };
    t.mock.method(globalThis, "fetch", async (url, options) => {
      calls.push({ url, options });
      return Response.json(
        status === 202 ? receipt : { message: "기준 프로필 없음" },
        { status },
      );
    });
    const video = new File(["video"], "squat.mp4", { type: "video/mp4" });
    assert.deepEqual(
      await precisionAnalysisApi.submit({ referenceId, video }),
      receipt,
    );
    assert.equal(calls[0].url, "/api/precision-analyses");
    assert.equal(calls[0].options.body.get("referenceId"), referenceId);
    assert.equal(calls[0].options.body.get("video").name, video.name);
    assert.equal(calls[0].options.body.get("video").size, video.size);
    assert.equal(calls[0].options.headers["X-MotionBook-Auth"], "1");
    assert.equal(calls[0].options.headers["Content-Type"], undefined);
    await analysisApi.submit({ referenceId, video });
    assert.equal(calls.at(-1).url, "/api/analyses");
    status = 409;
    await assert.rejects(precisionAnalysisApi.submit({ referenceId, video }), {
      status: 409,
    });
    t.mock.method(globalThis, "fetch", async () => {
      throw new TypeError("network");
    });
    await assert.rejects(
      precisionAnalysisApi.submit({ referenceId, video }),
      /network/,
    );
    for (const value of ["COMPLETED", "FAILED", "NOT_COMPARABLE"])
      assert.equal(isAnalysisTerminal(value), true);
    for (const value of ["QUEUED", "EXTRACTING", "COMPARING"])
      assert.equal(isAnalysisTerminal(value), false);
  } finally {
    await vite.close();
  }
});
