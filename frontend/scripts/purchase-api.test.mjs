import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";

test("구매 API 계약과 환불 검증 및 실제 응답 렌더링을 확인한다", async (t) => {
  const vite = await createServer({
    configFile: false,
    oxc: { jsx: { runtime: "automatic" } },
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: "custom",
  });
  try {
    const { purchaseApi, refundRequest, refundReasons } =
      await vite.ssrLoadModule("/src/services/purchases.js");
    const { LivePurchaseRecords } = await vite.ssrLoadModule(
      "/src/pages/PurchaseHistoryPage.jsx",
    );
    const { MockCheckoutCard } = await vite.ssrLoadModule(
      "/src/pages/MockCheckoutPage.jsx",
    );
    const render = (Component, props) =>
      renderToStaticMarkup(
        createElement(MemoryRouter, null, createElement(Component, props)),
      );

    assert.equal(Object.keys(refundReasons).length, 5);
    for (const reason of ["", "UNKNOWN"])
      assert.throws(() => refundRequest(reason, ""));
    for (const detail of ["", "  ", "a".repeat(501)]) {
      assert.throws(() => refundRequest("OTHER", detail), /1~500/);
    }
    const refund = refundRequest("OTHER", "  재생 문제  ");
    assert.deepEqual(refund, {
      refundReason: "OTHER",
      refundDetail: "재생 문제",
    });
    assert.equal(
      refundRequest("OTHER", "가".repeat(500)).refundDetail.length,
      500,
    );
    assert.equal(
      refundRequest("ACCIDENTAL_PURCHASE", "이전 입력").refundDetail,
      null,
    );

    const bought = {
      purchaseId: "purchase",
      productId: "product",
      productName: "기준 영상",
      amountKrw: 4500,
      status: "COMPLETED",
      purchasedAt: "2026-11-17T02:00:00Z",
    };
    const refunded = {
      ...bought,
      status: "REFUNDED",
      refundedAt: "2026-11-17T03:00:00Z",
      ...refund,
    };
    const queue = [
      [
        200,
        {
          productId: "product",
          referenceId: "reference",
          productName: "기준 영상",
          priceKrw: 5000,
          saleActive: true,
        },
      ],
      [201, bought],
      [200, bought],
      [200, [bought]],
      [200, refunded],
      [200, [refunded]],
      [401, { message: "로그인이 필요합니다." }],
      [404, { message: "구매 가능한 상품이 없습니다." }],
      [409, { message: "활성 단품이 중복됩니다." }],
    ];
    const calls = [];
    t.mock.method(globalThis, "fetch", async (url, options) => {
      calls.push({ url, ...options });
      const [status, payload] = queue.shift();
      return Response.json(payload, { status });
    });

    const signal = new AbortController().signal;
    const offer = await purchaseApi.product("reference", { signal });
    assert.equal(offer.priceKrw, 5000);
    assert.deepEqual(await purchaseApi.buy(offer.productId), bought);
    assert.deepEqual(await purchaseApi.buy(offer.productId), bought);
    assert.deepEqual(await purchaseApi.history({ signal }), [bought]);
    assert.deepEqual(
      await purchaseApi.refund(bought.purchaseId, refund),
      refunded,
    );
    assert.deepEqual(await purchaseApi.history({ signal }), [refunded]);
    await assert.rejects(() => purchaseApi.buy(offer.productId), {
      status: 401,
    });
    await assert.rejects(() => purchaseApi.product("reference"), {
      status: 404,
    });
    await assert.rejects(() => purchaseApi.product("reference"), {
      status: 409,
    });

    assert.deepEqual(
      calls.slice(0, 6).map(({ url, method }) => [url, method]),
      [
        ["/api/products/by-reference/reference", "GET"],
        ["/api/purchases", "POST"],
        ["/api/purchases", "POST"],
        ["/api/purchases/me", "GET"],
        ["/api/purchases/purchase/refund", "POST"],
        ["/api/purchases/me", "GET"],
      ],
    );
    assert.deepEqual(JSON.parse(calls[1].body), { productId: "product" });
    assert.deepEqual(JSON.parse(calls[4].body), refund);
    assert.ok(calls.every(({ credentials }) => credentials === "same-origin"));
    assert.equal(calls[1].headers["X-MotionBook-Auth"], "1");
    assert.equal(calls[0].signal, signal);

    const confirmed = render(MockCheckoutCard, {
      live: true,
      phase: "success",
      video: { title: bought.productName, priceKrw: bought.amountKrw },
    });
    assert.match(confirmed, /가상 구매 완료/);
    assert.match(confirmed, /4,500원/);
    assert.doesNotMatch(confirmed, /5,000원/);

    assert.match(
      render(LivePurchaseRecords, { records: [bought] }),
      /환불하기/,
    );
    const history = render(LivePurchaseRecords, { records: [refunded] });
    assert.match(history, /환불 완료/);
    assert.match(history, /환불 일시/);
    assert.match(history, /기타/);
    assert.match(history, /재생 문제/);
    assert.doesNotMatch(history, /환불하기/);
    assert.match(
      render(LivePurchaseRecords, { records: [] }),
      /구매 내역이 없습니다/,
    );
  } finally {
    await vite.close();
  }
});
