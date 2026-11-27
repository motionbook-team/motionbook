import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
});
try {
  const { PurchaseEntry } = await vite.ssrLoadModule(
    "/src/pages/HistoryPage.jsx",
  );
  const { refundRequest } = await vite.ssrLoadModule(
    "/src/services/purchases.js",
  );
  const base = {
    purchaseId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    productId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    productName: "허리 스트레칭 영상",
    productType: "VIDEO",
    referenceIds: ["cccccccc-cccc-4ccc-8ccc-cccccccccccc"],
    amountKrw: 4500,
    status: "COMPLETED",
    purchasedAt: "2026-11-20T10:00:00+09:00",
  };
  const render = (item) =>
    renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(
          "ul",
          null,
          createElement(PurchaseEntry, { item, onRefund: async () => {} }),
        ),
      ),
    );

  test("completed purchase shows product name, video link, and per-purchase refund button", () => {
    const html = render(base);
    assert.match(html, /허리 스트레칭 영상/);
    assert.match(html, /4,500원/);
    assert.match(html, /환불하기/);
    assert.match(html, /\/videos\/cccccccc-cccc-4ccc-8ccc-cccccccccccc/);
  });
  test("refunded purchase stays visible with status but no refund or viewing action", () => {
    const html = render({
      ...base,
      status: "REFUNDED",
      refundedAt: "2026-11-20T11:00:00+09:00",
      refundReason: "ACCIDENTAL_PURCHASE",
    });
    assert.match(html, /환불 완료/);
    assert.match(html, /실수로 구매/);
    assert.doesNotMatch(html, /환불하기|영상 보기/);
  });
  test("refund form payload validation remains enforced", () => {
    assert.deepEqual(refundRequest("ACCIDENTAL_PURCHASE", ""), {
      refundReason: "ACCIDENTAL_PURCHASE",
      refundDetail: null,
    });
    assert.throws(() => refundRequest("OTHER", "   "));
  });
} finally {
  await vite.close();
}
