import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
    const {
      default: Page,
      isUsablePrecisionReference: usable,
      getComparisonSetup,
      getComparisonError,
      ComparisonModeSelection,
      getReferenceAvailability,
      getReferenceLoadError,
    } = await vite.ssrLoadModule("/src/pages/ComparePage.jsx");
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
    const loaded = (reference) => ({
      referenceId,
      reference,
      loading: false,
      access: true,
    });
    for (const mode of [null, "PRECISION", "COMMON_COMPARISON"]) {
      const setup = getComparisonSetup(loaded(ref), referenceId, mode);
      assert.equal(setup.precision, true);
      assert.equal(setup.usable, true);
      assert.equal(setup.api, precisionAnalysisApi);
      assert.equal(
        renderToStaticMarkup(
          createElement(ComparisonModeSelection, {
            reference: setup.reference,
            mode,
          }),
        ),
        "",
      );
    }
    for (const exerciseId of ["PUSHUP", "PLANK", "OTHER"]) {
      const setup = getComparisonSetup(
        loaded({ ...ref, exerciseId }),
        referenceId,
        "COMMON_COMPARISON",
      );
      assert.equal(setup.precision, false);
      assert.equal(setup.api, analysisApi);
      assert.equal(setup.usable, true);
      assert.match(
        renderToStaticMarkup(
          createElement(ComparisonModeSelection, {
            reference: setup.reference,
            mode: "COMMON_COMPARISON",
            onChange: () => {},
          }),
        ),
        /공통 AI 비교/,
      );
      assert.equal(
        getComparisonSetup(
          loaded({ ...ref, exerciseId }),
          referenceId,
          "PRECISION",
        ).usable,
        exerciseId === "PLANK",
      );
    }
    for (const state of [
      { ...loaded(ref), loading: true },
      { ...loaded(ref), referenceId: "previous-reference" },
    ])
      assert.equal(
        getComparisonSetup(state, referenceId, "COMMON_COMPARISON").usable,
        false,
      );
    const unclassified = loaded({ ...ref, exerciseId: null });
    const commonUnclassified = getComparisonSetup(
      unclassified,
      referenceId,
      "COMMON_COMPARISON",
    );
    assert.equal(commonUnclassified.usable, true);
    assert.equal(commonUnclassified.api, analysisApi);
    assert.equal(
      getComparisonSetup(unclassified, referenceId, "PRECISION").usable,
      false,
    );
    for (const change of [{ processingStatus: "PROCESSING" }, { hidden: true }])
      assert.equal(
        getComparisonSetup(
          loaded({ ...ref, ...change }),
          referenceId,
          "COMMON_COMPARISON",
        ).usable,
        false,
      );
    assert.equal(
      getComparisonSetup(
        { ...loaded(ref), access: false },
        referenceId,
        "COMMON_COMPARISON",
      ).usable,
      false,
    );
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
    assert.match(
      getReferenceAvailability({ ...ref, exerciseId: null }, true, false),
      /공통 AI 비교는 가능/,
    );
    assert.match(
      getReferenceAvailability({ ...ref, exerciseId: null }, true, true),
      /정밀 분석은 사용할 수 없습니다/,
    );
    assert.match(
      getReferenceAvailability(
        { ...ref, processingStatus: "PROCESSING" },
        true,
        true,
      ),
      /처리 중/,
    );
    assert.match(
      getReferenceAvailability(
        { ...ref, processingStatus: "FAILED" },
        true,
        true,
      ),
      /처리가 실패/,
    );
    assert.match(
      getReferenceAvailability({ ...ref, hidden: true }, true, true),
      /공개된 기준 영상/,
    );
    assert.match(
      getReferenceAvailability(
        { ...ref, publicationStatus: "DRAFT" },
        true,
        true,
      ),
      /공개된 기준 영상/,
    );
    assert.match(
      getReferenceAvailability(ref, false, true),
      /이용 권한이 없습니다/,
    );
    assert.match(
      getReferenceAvailability(ref, true, true),
      /분석을 요청할 수 있습니다.*프로필.*서버에서 확인/,
    );
    assert.doesNotMatch(
      getReferenceAvailability(ref, true, true),
      /생성 완료|생성 중/,
    );
    assert.match(
      getReferenceAvailability({ ...ref, exerciseId: "PUSHUP" }, true, true),
      /SQUAT으로 분류/,
    );
    assert.equal(getReferenceAvailability(null, true, true), "");
    for (const exerciseId of ["PUSHUP", "PLANK", "OTHER"])
      assert.equal(
        getReferenceAvailability({ ...ref, exerciseId }, true, false),
        "분석을 요청할 수 있습니다.",
      );
    assert.match(getReferenceLoadError({ status: 401 }), /로그인/);
    assert.match(getReferenceLoadError({ status: 403 }), /권한이 없습니다/);
    const unavailable = getReferenceLoadError({ status: 404 });
    assert.match(unavailable, /공개 및 처리 상태/);
    assert.doesNotMatch(unavailable, /처리 중입니다|분류 대기입니다/);
    assert.equal(getReferenceLoadError({ message: "network" }), "network");
    const { AuthContext } = await vite.ssrLoadModule(
      "/src/context/authContext.js",
    );
    const render = (url, member = { memberId: "test-member" }) =>
      renderToStaticMarkup(
        createElement(
          MemoryRouter,
          { initialEntries: [url] },
          createElement(
            AuthContext.Provider,
            { value: { member, loading: false, expire() {} } },
            createElement(Page),
          ),
        ),
      );
    assert.match(render("/compare"), /<h1>전문가 영상과 내 동작 비교<\/h1>/);
    const guestHtml = render(
      `/compare?referenceId=${referenceId}&mode=PRECISION`,
      null,
    );
    assert.match(guestHtml, /class="shell inner-page history"/);
    assert.match(guestHtml, /class="empty login-required-notice"/);
    assert.match(guestHtml, /로그인이 필요합니다\./);
    assert.match(
      guestHtml,
      /로그인하면 선택한 전문가 영상을 시청할 수 있습니다\./,
    );
    assert.match(guestHtml, /href="\/login"/);
    assert.doesNotMatch(guestHtml, /공통·정밀 분석을 시작하려면 로그인/);
    assert.doesNotMatch(guestHtml, /type="file"/);
    assert.match(
      readFileSync(
        new URL("../src/pages/ComparePage.jsx", import.meta.url),
        "utf8",
      ),
      /returnPath=\{compareReturn\}/,
    );
    const html = render(`/compare?referenceId=${referenceId}&mode=PRECISION`);
    assert.match(html, /<h1>스쿼트 AI 자세 분석<\/h1>/);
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
      await getComparisonSetup(
        loaded(ref),
        referenceId,
        "COMMON_COMPARISON",
      ).api.submit({ referenceId, video }),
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
    assert.match(
      getComparisonError(
        {
          status: 409,
          message: "Squat precision reference profile must be prepared first.",
        },
        true,
      ),
      /기준 프로필이 아직 준비되지 않았습니다/,
    );
    assert.equal(
      getComparisonError({ status: 403, message: "권한 없음" }, true),
      "권한 없음",
    );
    const beforeFailure = calls.length;
    await assert.rejects(
      getComparisonSetup(
        loaded(ref),
        referenceId,
        "COMMON_COMPARISON",
      ).api.submit({ referenceId, video }),
      { status: 409 },
    );
    assert.equal(calls.length, beforeFailure + 1);
    assert.equal(calls.at(-1).url, "/api/precision-analyses");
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
