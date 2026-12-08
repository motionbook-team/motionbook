import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
});
try {
  const { default: HistoryPage } = await vite.ssrLoadModule(
    "/src/pages/HistoryPage.jsx",
  );
  const { AuthContext } = await vite.ssrLoadModule(
    "/src/context/authContext.js",
  );
  const { AppContext } = await vite.ssrLoadModule("/src/context/appContext.js");
  const member = {
    memberId: "00000000-0000-4000-8000-000000000001",
    role: "USER",
  };
  function page(url) {
    return renderToString(
      createElement(
        MemoryRouter,
        { initialEntries: [url] },
        createElement(
          AppContext.Provider,
          { value: { go: () => {} } },
          createElement(
            AuthContext.Provider,
            { value: { member, loading: false, error: null } },
            createElement(HistoryPage),
          ),
        ),
      ),
    );
  }
  test("history defaults to analysis and offers purchased content tab", () => {
    const html = page("/history");
    assert.match(html, /운동 분석 기록/);
    assert.match(html, /구매한 콘텐츠/);
    assert.match(html, /성장 리포트/);
    assert.match(html, /비교 분석/);
    assert.match(html, /aria-selected="true"/);
    assert.match(html, /운동 분석 기록을 불러오는 중입니다/);
    assert.doesNotMatch(html, /시연용 기록|82점/);
  });
  test("explicit demo remains separate from actual member history", () => {
    assert.match(page("/history?demo=records"), /시연용 기록/);
    assert.doesNotMatch(
      page("/history?demo=records"),
      /82(?:<!-- -->)?점|점수|<progress/,
    );
    assert.match(page("/history?demo=records"), /스쿼트|완료/);
    assert.match(page("/history?demo=empty"), /아직 기록된 운동이 없습니다/);
  });
  test("learning tab loads purchased content instead of mock history", () => {
    const html = page("/history?tab=learning");
    assert.match(html, /구매 내역을 불러오는 중입니다/);
    assert.doesNotMatch(html, /시연용 기록/);
    assert.match(html, /role="tabpanel"/);
  });
  for (const tab of ["growth", "comparison"]) {
    test(`${tab} tab remains selected independently of purchased content`, () => {
      const html = page("/history?tab=" + tab);
      assert.match(
        html,
        new RegExp(`id="history-tab-${tab}"[^>]*aria-selected="true"`),
      );
      assert.match(html, /운동 분석 기록을 불러오는 중입니다/);
      assert.doesNotMatch(html, /구매 내역을 불러오는 중입니다|시연용 기록/);
    });
  }
} finally {
  await vite.close();
}
