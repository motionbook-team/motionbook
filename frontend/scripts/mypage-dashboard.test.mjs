import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";

test("마이페이지 활동 요약은 기존 운동·구매 데이터를 대시보드 카드로 표시한다", async () => {
  const vite = await createServer({
    configFile: false,
    oxc: { jsx: { runtime: "automatic" } },
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: "custom",
  });
  try {
    const { MyPageActivityView } = await vite.ssrLoadModule(
      "/src/pages/MyPageActivity.jsx",
    );
    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(MyPageActivityView, {
          analysis: {
            data: {
              page: 0,
              hasMore: false,
              items: [
                {
                  analysisId: "analysis-squat",
                  exerciseId: "SQUAT",
                  status: "COMPLETED",
                  score: 91,
                  createdAt: "2026-11-29T10:00:00+09:00",
                },
                {
                  analysisId: "analysis-pushup",
                  exerciseId: "PUSHUP",
                  status: "FAILED",
                  createdAt: "2026-11-28T10:00:00+09:00",
                },
              ],
            },
          },
          purchases: {
            data: [
              {
                purchaseId: "purchase-yoga",
                productId: "product-yoga",
                productType: "VIDEO",
                referenceIds: ["reference-yoga"],
                status: "COMPLETED",
                purchasedAt: "2026-11-27T10:00:00+09:00",
                productName: "요가 전사 자세",
              },
            ],
          },
          onAnalysisRetry() {},
          onPurchaseRetry() {},
        }),
      ),
    );
    assert.match(markup, /운동 분석/);
    assert.match(markup, /구매 콘텐츠/);
    assert.match(markup, /완료 분석/);
    assert.match(markup, /최근 운동 활동/);
    assert.match(markup, /최근 구매 콘텐츠/);
    assert.match(markup, /스쿼트/);
    assert.match(markup, /푸시업/);
    assert.match(markup, /요가 전사 자세/);
    assert.doesNotMatch(markup, /91점/);
    assert.match(markup, /<strong>2<\/strong>/);
    assert.match(markup, /<strong>1<\/strong>/);
    assert.doesNotMatch(markup, /@gmail\.com|member@example\.com/);
    assert.equal(markup.split("<li").length - 1, 3);
  } finally {
    await vite.close();
  }
});
