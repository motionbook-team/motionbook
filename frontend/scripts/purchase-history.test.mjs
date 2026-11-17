import assert from "node:assert/strict";
import test from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";

test("구매 내역 목록, 빈 상태, 세션 상태를 렌더링한다", async () => {
  const cacheDir = await mkdtemp(
    join(tmpdir(), "motionbook-purchase-history-"),
  );
  let vite;
  try {
    vite = await createServer({
      cacheDir,
      configFile: false,
      oxc: { jsx: { runtime: "automatic" } },
      server: { middlewareMode: true, watch: null, ws: false },
      optimizeDeps: { noDiscovery: true, include: [] },
      appType: "custom",
    });
    const { default: Page } = await vite.ssrLoadModule(
      "/src/pages/PurchaseHistoryPage.jsx",
    );
    const { AuthContext } = await vite.ssrLoadModule(
      "/src/context/authContext.js",
    );

    const render = (auth, url = "/") =>
      renderToStaticMarkup(
        createElement(
          MemoryRouter,
          { initialEntries: [url] },
          createElement(
            AuthContext.Provider,
            { value: auth },
            createElement(Page, { demo: true }),
          ),
        ),
      );

    const signedIn = { member: { memberId: "test" }, loading: false };
    const list = render(signedIn);
    assert.match(list, /시연용 구매 내역입니다/);
    assert.match(list, /측면 스쿼트 자세 가이드/);
    assert.match(list, /푸시업 기본 자세 가이드/);
    assert.match(list, /12,000원/);
    assert.match(list, /9,500원/);
    assert.match(list, /결제 완료/);
    assert.match(list, /결제 실패/);
    assert.match(list, /결제 시도 일시/);
    assert.equal((list.match(/<time /g) ?? []).length, 2);

    const empty = render(signedIn, "/?demo=empty");
    assert.match(empty, /구매 내역이 없습니다/);
    assert.match(empty, /href="\/library"/);
    assert.doesNotMatch(empty, /12,000원/);

    const guest = render({ member: null, loading: false });
    assert.match(guest, /로그인이 필요합니다/);
    assert.match(guest, /href="\/login"/);
    assert.doesNotMatch(guest, /12,000원/);

    const loading = render({ member: null, loading: true });
    assert.match(loading, /role="status"/);
    assert.match(loading, /로그인 상태를 확인하고 있습니다/);
    assert.doesNotMatch(loading, /href="\/login"|12,000원/);

    const error = render({
      member: null,
      loading: false,
      error: "로그인 상태를 확인하지 못했습니다.",
    });
    assert.match(error, /role="alert"/);
    assert.match(error, /로그인 상태를 확인하지 못했습니다/);
  } finally {
    await vite?.close();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
