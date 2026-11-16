import assert from "node:assert/strict";
import test from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";

import { createServer } from "vite";

test("결제 시연 카드와 세션 상태를 기존 라우팅 등록 없이 렌더링한다", async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), "motionbook-checkout-"));
  const vite = await createServer({
    cacheDir,
    configFile: false,
    oxc: { jsx: { runtime: "automatic" } },
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    environments: {
      client: { optimizeDeps: { noDiscovery: true, include: [] } },
    },
    appType: "custom",
  });
  try {
    const { default: Page, MockCheckoutCard } = await vite.ssrLoadModule(
      "/src/pages/MockCheckoutPage.jsx",
    );
    const { AuthContext } = await vite.ssrLoadModule(
      "/src/context/authContext.js",
    );
    const render = (element, initialEntries = ["/"]) =>
      renderToStaticMarkup(
        createElement(MemoryRouter, { initialEntries }, element),
      );
    const renderPage = (auth, url = "/") =>
      render(
        createElement(
          AuthContext.Provider,
          { value: auth },
          createElement(Page),
        ),
        [url],
      );

    assert.match(renderPage({ loading: true }), /구매 정보를 확인/);
    const guest = renderPage(
      { loading: false, member: null },
      "/?demo=success",
    );
    assert.match(guest, /로그인이 필요합니다/);
    assert.match(guest, /href="\/login"/);
    assert.doesNotMatch(guest, /<button|구매 확인|시연 결제 성공/);
    const signedIn = { loading: false, member: { memberId: "test" } };
    assert.match(renderPage(signedIn), /기준 영상이 선택되지 않았습니다/);
    const confirm = renderPage(signedIn, "/?demo=failed");
    assert.match(confirm, /구매 확인/);
    assert.match(confirm, /시연용 샘플/);
    assert.match(confirm, /12,000원/);
    assert.match(confirm, /<button type="button"[^>]*>결제하기<\/button>/);

    const video = { title: "기준 영상", exerciseId: "SQUAT", priceKrw: 35000 };
    const success = render(
      createElement(MockCheckoutCard, {
        phase: "success",
        video,
        source: "reference",
        returnTo: "/videos/test",
      }),
    );
    assert.match(success, /시연 결제 성공/);
    assert.match(success, /35,000원/);
    assert.match(success, /href="\/videos\/test"/);
    assert.match(success, /기준 영상 조회/);
    assert.match(success, /실제 결제나 영상 이용 권한은 발생하지 않습니다/);
    assert.doesNotMatch(success, /<button|href="\/studio|href="[^"]*\/video"/);
    const failed = render(createElement(MockCheckoutCard, { phase: "failed" }));
    assert.match(failed, /시연 결제 실패/);
    assert.match(failed, /<button type="button"[^>]*>다시 시도<\/button>/);
    assert.match(failed, /실패 상황을 확인하기 위한 시연/);
    assert.doesNotMatch(failed, /결제하기|시연 결제 성공/);
    assert.match(
      render(createElement(MockCheckoutCard, { phase: "unavailable" })),
      /구매할 영상 정보를 확인할 수 없습니다/,
    );
  } finally {
    await vite.close();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
