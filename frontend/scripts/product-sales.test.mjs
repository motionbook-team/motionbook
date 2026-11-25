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
});
after(() => vite.close());
const { createProductSaleManager, productSaleAction } =
  await vite.ssrLoadModule("/src/services/productSales.js");
const { ProductSaleStatus } = await vite.ssrLoadModule(
  "/src/components/videos/ProductSaleControls.jsx",
);
const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const productId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const video = Object.freeze({
  referenceId: id,
  title: "테스트 영상",
  processingStatus: "READY",
  publicationStatus: "PUBLISHED",
  hidden: false,
  priceKrw: 30000,
});
const product = (status) => ({
  referenceId: id,
  productId: status === "UNREGISTERED" ? null : productId,
  status,
});
function manager(onBusy) {
  let state;
  const api = createProductSaleManager(
    id,
    (next) => {
      state = next;
    },
    onBusy,
  );
  return { api, state: () => state };
}
function markup(state, extraVideo = {}) {
  return renderToStaticMarkup(
    createElement(ProductSaleStatus, {
      video: { ...video, ...extraVideo },
      state,
      onReload() {},
      onChange() {},
    }),
  );
}

test("server states provide register, stop and resume actions without inventing a product", () => {
  for (const [status, label, saleActive, text] of [
    ["UNREGISTERED", "판매 등록", true, "상품 없음"],
    ["ACTIVE", "판매 중지", false, "판매 중"],
    ["STOPPED", "판매 재개", true, "판매 중지"],
  ]) {
    assert.deepEqual(productSaleAction(video, product(status)), {
      label,
      saleActive,
      disabled: false,
    });
    const html = markup({ product: product(status) });
    assert.ok(html.includes(label));
    assert.ok(html.includes(`상품 판매 상태 · ${text}`));
  }
  assert.equal(productSaleAction(video, null), null);
  assert.equal(productSaleAction(video, { status: "UNKNOWN" }), null);
  assert.doesNotMatch(markup({ loading: true, product: null }), /판매 등록/);
  assert.doesNotMatch(
    markup({ error: "상품 API 오류", product: null }),
    /판매 등록/,
  );
});

test("activation requires existing backend conditions; stopping remains available", () => {
  for (const change of [
    { processingStatus: "PROCESSING" },
    { publicationStatus: "DRAFT" },
    { hidden: true },
    { priceKrw: 0 },
    { accessMode: "PACKAGE_ONLY" },
  ]) {
    assert.equal(
      productSaleAction({ ...video, ...change }, product("STOPPED")).disabled,
      true,
    );
    assert.equal(
      productSaleAction({ ...video, ...change }, product("ACTIVE")).disabled,
      false,
    );
  }
  assert.match(
    markup({ product: product("STOPPED") }, { priceKrw: 0 }),
    /disabled/,
  );
  assert.match(
    markup({ product: product("ACTIVE"), busy: true }),
    /상품 처리 중/,
  );
});

test("registration, stopping and resuming reuse PUT then GET without publication changes", async (t) => {
  for (const [initial, resulting, active] of [
    ["UNREGISTERED", "ACTIVE", true],
    ["ACTIVE", "STOPPED", false],
    ["STOPPED", "ACTIVE", true],
  ]) {
    const calls = [];
    const queue = [product(initial), product(resulting), product(resulting)];
    t.mock.method(globalThis, "fetch", async (url, options) => {
      calls.push({ url, options });
      return Response.json(queue.shift());
    });
    const current = manager();
    await current.api.load();
    await current.api.change(video);
    assert.deepEqual(
      calls.map(({ options }) => options.method),
      ["GET", "PUT", "GET"],
    );
    assert.ok(
      calls.every(
        ({ url }) => url === `/api/experts/me/products/by-reference/${id}`,
      ),
    );
    assert.deepEqual(JSON.parse(calls[1].options.body), { saleActive: active });
    assert.equal(calls[1].options.headers["X-MotionBook-Auth"], "1");
    assert.equal(calls[1].options.credentials, "same-origin");
    assert.equal(current.state().product.status, resulting);
    assert.equal(current.state().product.productId, productId);
    assert.equal(video.publicationStatus, "PUBLISHED");
    // A new UI instance obtains the persisted status from GET, not a local default.
    t.mock.method(globalThis, "fetch", async () =>
      Response.json(product(resulting)),
    );
    const reopened = manager();
    await reopened.api.load();
    assert.equal(reopened.state().product.status, resulting);
    current.api.dispose();
    reopened.api.dispose();
  }
});

test("synchronous duplicate clicks send one mutation and retain the busy lock through refresh", async (t) => {
  const calls = [],
    busy = [];
  let resolvePut;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(options.method);
    if (options.method === "PUT")
      return new Promise((resolve) => {
        resolvePut = resolve;
      });
    return Response.json(product(calls.length === 1 ? "ACTIVE" : "STOPPED"));
  });
  const current = manager((value) => busy.push(value));
  await current.api.load();
  const first = current.api.change(video);
  await current.api.change(video);
  assert.equal(current.state().busy, true);
  assert.deepEqual(calls, ["GET", "PUT"]);
  resolvePut(Response.json(product("STOPPED")));
  await first;
  assert.deepEqual(calls, ["GET", "PUT", "GET"]);
  assert.deepEqual(busy, [true, false]);
});

test("failed mutation clears uncertain state and requires a read before another mutation", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(options.method);
    return options.method === "PUT"
      ? Response.json({ message: "상품 API 오류" }, { status: 500 })
      : Response.json(product("ACTIVE"));
  });
  const current = manager();
  await current.api.load();
  await current.api.change(video);
  await current.api.change(video);
  assert.deepEqual(calls, ["GET", "PUT"]);
  assert.equal(current.state().product, null);
  assert.equal(current.state().busy, false);
  assert.match(current.state().error, /상품 판매 변경 결과/);
  await current.api.load();
  assert.equal(current.state().product.status, "ACTIVE");
});

test("successful mutation with failed refresh reports uncertainty without claiming success", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return calls === 3
      ? Response.json({ message: "조회 실패" }, { status: 503 })
      : Response.json(product(calls === 1 ? "ACTIVE" : "STOPPED"));
  });
  const current = manager();
  await current.api.load();
  await current.api.change(video);
  assert.equal(current.state().notice, "");
  assert.equal(current.state().product, null);
  assert.match(current.state().error, /처리되었지만 최신 상태/);
});

test("failed or mismatched GET never becomes an unregistered product", async (t) => {
  for (const response of [
    Response.json({ message: "권한 없음" }, { status: 403 }),
    Response.json({ ...product("ACTIVE"), referenceId: "wrong" }),
    Response.json({ ...product("ACTIVE"), productId: null }),
  ]) {
    t.mock.method(globalThis, "fetch", async () => response);
    const current = manager();
    await current.api.load();
    assert.equal(current.state().product, null);
    assert.match(current.state().error, /상품 판매 상태 조회 실패/);
  }
});

test("an unmounted view ignores a late response", async (t) => {
  let resolve;
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const current = manager();
  const loading = current.api.load();
  const before = current.state();
  current.api.dispose();
  resolve(Response.json(product("ACTIVE")));
  await loading;
  assert.equal(current.state(), before);
});

test("publication handler retains its API and never invokes the product API", async () => {
  const source = await readFile(
    new URL("../src/components/videos/VideoManagePanel.jsx", import.meta.url),
    "utf8",
  );
  const handler = source.slice(
    source.indexOf("async function changePublication"),
    source.indexOf("async function confirmDelete"),
  );
  assert.match(handler, /setVideoPublication/);
  assert.doesNotMatch(handler, /setProductSale|productSaleStatus/);
  assert.match(handler, /publicationPending.current/);
});
