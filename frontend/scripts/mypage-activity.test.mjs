import assert from "node:assert/strict";
import { after, test } from "node:test";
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
});
after(() => vite.close());
const {
  analysisActivity,
  purchaseActivity,
  fetchActivityPurchases,
  activityPurchaseLink,
} = await vite.ssrLoadModule("/src/services/mypageActivity.js");
const { fetchAnalysisHistory } = await vite.ssrLoadModule(
  "/src/services/analysisHistory.js",
);
const { default: MyPageActivity, MyPageActivityView } =
  await vite.ssrLoadModule("/src/pages/MyPageActivity.jsx");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const record = {
  analysisId: id(1),
  exerciseId: "SQUAT",
  analysisMode: "PRECISION",
  status: "COMPLETED",
  score: 81.4,
  createdAt: "2026-11-24T12:00:00Z",
  finishedAt: "2026-11-24T12:01:00Z",
};
const purchase = {
  purchaseId: id(2),
  productId: id(3),
  productName: "실제 구매 상품",
  amountKrw: 1000,
  status: "COMPLETED",
  purchasedAt: "2026-11-24T11:00:00Z",
};
const content = {
  purchaseId: id(2),
  productId: id(3),
  productType: "VIDEO",
  referenceIds: [id(4)],
};
const page = (items = [record], hasMore = true) => ({
  items,
  page: 0,
  size: 20,
  hasMore,
});
const member = {
  memberId: id(9),
  nickname: "운동 회원",
  email: "member@example.com",
  role: "USER",
};
const render = (props = {}) =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(MyPageActivityView, { member, ...props }),
    ),
  );

test("analysis totals are known only for a complete first page and pending scores never become recent scores", () => {
  const pending = {
    ...record,
    analysisId: id(5),
    createdAt: "2026-11-25T12:00:00Z",
    status: "COMPARING",
    score: 100,
  };
  const data = page([
    record,
    pending,
    { ...record, analysisId: id(6), status: "FAILED", score: null },
  ]);
  const before = JSON.stringify(data);
  const summary = analysisActivity(data);
  assert.equal(summary.total, null);
  assert.equal(summary.pending, 1);
  assert.equal(summary.failed, 1);
  assert.equal(summary.scored.analysisId, record.analysisId);
  assert.equal(summary.records[0].analysisId, pending.analysisId);
  assert.equal(analysisActivity(page([record], false)).total, 1);
  assert.equal(analysisActivity({ ...page([], false), page: 1 }).total, null);
  assert.equal(JSON.stringify(data), before);
});

test("purchase count uses distinct non-refunded products and recent purchase ordering is immutable", () => {
  const records = [
    { ...purchase, purchaseId: id(6), status: "REFUNDED" },
    purchase,
    { ...purchase, purchaseId: id(5), purchasedAt: "2026-11-25T11:00:00Z" },
  ];
  const before = JSON.stringify(records);
  const summary = purchaseActivity(records);
  assert.equal(summary.count, 1);
  assert.equal(summary.recent[0].purchaseId, id(5));
  assert.equal(summary.recent.length, 2);
  assert.equal(JSON.stringify(records), before);
  assert.equal(
    activityPurchaseLink({ ...purchase, ...content }),
    "/videos/" + id(4),
  );
  assert.equal(
    activityPurchaseLink({ ...purchase, productType: "PACKAGE" }),
    "/packages/" + id(3),
  );
  assert.equal(activityPurchaseLink(purchase), "/history?tab=learning");
});

test("existing session APIs and Motion Diary pagination are reused without client member IDs", async (t) => {
  const calls = [];
  const signal = new AbortController().signal;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(url);
    assert.equal(options.method, "GET");
    assert.equal(options.credentials, "same-origin");
    if (url === "/api/purchases/me") {
      assert.equal(options.signal, signal);
      return Response.json([purchase]);
    }
    if (url === "/api/purchases/me/learning") return Response.json([content]);
    assert.equal(url, "/api/analyses?page=0&size=20");
    return Response.json(page());
  });
  assert.deepEqual(await fetchActivityPurchases({ signal }), [
    { ...content, ...purchase },
  ]);
  assert.deepEqual(await fetchAnalysisHistory(0, 20, { signal }), page());
  assert.equal(calls.length, 3);
});

test("incomplete or invalid purchase responses fail rather than showing fabricated zero", async (t) => {
  for (const payload of [
    null,
    { items: [] },
    [{ ...purchase, purchasedAt: null }],
    [{ ...purchase, status: "UNKNOWN" }],
  ]) {
    t.mock.method(globalThis, "fetch", async (url) =>
      Response.json(url.endsWith("/learning") ? [content] : payload),
    );
    await assert.rejects(fetchActivityPurchases(), /응답/);
  }
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ message: "error" }, { status: 503 }),
  );
  await assert.rejects(fetchActivityPurchases(), { status: 503 });
});

test("independent loading, missing API, authentication, empty, and populated states have truthful messages", () => {
  assert.match(render(), /불러오는 중/);
  const partial = render({
    analysis: { error: { status: 405 } },
    purchases: { data: [{ ...purchase, ...content }] },
  });
  assert.match(partial, /분석 기록 API가 연결되지/);
  assert.match(partial, /<strong>1<\/strong>/);
  assert.match(partial, /실제 구매 상품/);
  assert.match(partial, /최근 구매 콘텐츠/);
  assert.doesNotMatch(partial, /\d+%|전체 0건/);
  assert.match(
    render({ purchases: { error: { status: 401 } } }),
    /세션이 만료/,
  );
  const full = render({ analysis: { data: page() }, purchases: { data: [] } });
  assert.doesNotMatch(full, /81점|평균 점수|최고 점수|<progress|<svg/);
  assert.match(full, /최근 조회 범위 기준/);
  assert.ok(full.includes("/report?analysisId=" + id(1)));
  const empty = render({
    analysis: { data: page([], false) },
    purchases: { data: [] },
  });
  assert.match(empty, /전체 분석 기록/);
  assert.match(empty, /아직 운동 분석 기록이 없습니다/);
  assert.match(empty, /아직 구매한 콘텐츠가 없습니다/);
});

test("MyPageActivity preserves default export, member props, and omits duplicate account management link", () => {
  const html = renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(MyPageActivity, { member }),
    ),
  );
  assert.match(html, /회원님의 운동 및 구매 기록을 한눈에 확인하세요/);
  assert.doesNotMatch(html, /href="\/account"|프로필 · 회원 정보 관리/);
});
