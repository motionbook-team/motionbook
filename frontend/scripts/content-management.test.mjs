import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

try {
  const { default: ExpertManagePage } = await vite.ssrLoadModule(
    "/src/pages/ExpertManagePage.jsx",
  );
  const { AuthContext } = await vite.ssrLoadModule(
    "/src/context/authContext.js",
  );

  test("expert content center consolidates video, package and sales navigation", () => {
    const html = renderToString(
      createElement(
        MemoryRouter,
        { initialEntries: ["/expert/manage"] },
        createElement(
          AuthContext.Provider,
          {
            value: {
              member: {
                memberId: "00000000-0000-4000-8000-000000000001",
                role: "EXPERT",
              },
            },
          },
          createElement(ExpertManagePage),
        ),
      ),
    );
    assert.match(html, /전문가 콘텐츠 센터/);
    assert.match(html, /콘텐츠 관리/);
    assert.match(html, /판매 내역/);
    assert.match(html, /단일 영상/);
    assert.match(html, />패키지</);
    assert.match(html, /영상 1개 등록/);
    assert.match(html, /영상 여러 개 등록/);
    assert.match(html, /aria-label="콘텐츠 유형"/);
    assert.match(html, /aria-label="영상 등록 방식"/);
    assert.doesNotMatch(html, /기존 영상 관리/);
  });
} finally {
  await vite.close();
}
