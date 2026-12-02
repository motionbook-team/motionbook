import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";

import { myPageExpertMenu } from "../src/pages/myPageExpertMenu.js";
import { activateWorkspace } from "../src/pages/memberNavigation.js";

test("header and floating workspace selectors do not navigate when switching roles", () => {
  const header = readFileSync(
    new URL("../src/components/layout/SiteHeader.jsx", import.meta.url),
    "utf8",
  );
  const dock = readFileSync(
    new URL("../src/components/layout/DevPreviewDock.jsx", import.meta.url),
    "utf8",
  );

  assert.match(header, /activateWorkspace\(next, workspaces, SetRole\)/);
  assert.doesNotMatch(header, /path\(groups\.find/);
  assert.match(dock, /activateWorkspace\(next, availableWorkspaces, SetRole\)/);
  assert.doesNotMatch(dock, /navigate\(groups\[next\]\.entry\)/);
});

test("workspace switching changes only the selected menu role", () => {
  let activeRole = "user";
  const changes = [];
  const setRole = (next) => {
    activeRole = next;
    changes.push(next);
  };

  assert.equal(activateWorkspace("admin", ["user", "admin"], setRole), true);
  assert.equal(activeRole, "admin");
  assert.deepEqual(changes, ["admin"]);
  assert.equal(activateWorkspace("admin", ["user"], setRole), false);
  assert.deepEqual(changes, ["admin"]);
});

test("expert menus follow the server qualification and application states", () => {
  const menu = (qualificationStatus, application) =>
    myPageExpertMenu({
      qualificationStatus,
      latestApplication: application ? { status: application } : null,
    });
  assert.equal(menu("NONE").canApply, true);
  assert.equal(menu("NONE", "PENDING").status, "전문가 신청 심사 중");
  assert.equal(
    menu("NONE", "REJECTED").status,
    "\uc7ac\uc2ec\uc0ac \uc2e0\uccad \uac00\ub2a5",
  );
  assert.equal(menu("NONE", "REJECTED").canApply, true);
  assert.deepEqual(
    menu("ACTIVE", "PENDING").links.map(({ to }) => to),
    ["/expert/manage", "/expert/manage/profile", "/account/sales"],
  );
  assert.deepEqual(
    menu("REVOKED", "PENDING").links.map(({ to }) => to),
    ["/account/sales"],
  );
  for (const blocked of [
    menu("NONE", "PENDING"),
    menu("NONE", "APPROVED"),
    menu("UNKNOWN"),
    myPageExpertMenu(null),
  ]) {
    assert.equal(blocked.canApply, undefined);
    assert.equal(blocked.links, undefined);
  }
});

test("학습실·기록 메뉴를 마이페이지에 모으고 나머지 헤더를 유지한다", async () => {
  const vite = await createServer({
    configFile: false,
    oxc: { jsx: { runtime: "automatic" } },
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: "custom",
  });
  try {
    const { default: MyPage } = await vite.ssrLoadModule(
      "/src/pages/MyPage.jsx",
    );
    const { default: Header } = await vite.ssrLoadModule(
      "/src/components/layout/SiteHeader.jsx",
    );
    const { AuthContext } = await vite.ssrLoadModule(
      "/src/context/authContext.js",
    );
    const { AppContext } = await vite.ssrLoadModule(
      "/src/context/appContext.js",
    );
    const { ExpertQualificationContext } = await vite.ssrLoadModule(
      "/src/context/expertQualificationContext.js",
    );
    const render = (
      Component,
      member = null,
      role = "user",
      qualificationStatus = "NONE",
    ) =>
      renderToStaticMarkup(
        createElement(
          MemoryRouter,
          null,
          createElement(
            AppContext.Provider,
            { value: { role, SetRole() {}, go() {} } },
            createElement(
              AuthContext.Provider,
              { value: { member, loading: false } },
              createElement(
                ExpertQualificationContext.Provider,
                { value: { summary: { qualificationStatus } } },
                createElement(Component),
              ),
            ),
          ),
        ),
      );
    const page = render(MyPage);
    assert.match(page, /class="empty login-required-notice"/);
    assert.match(page, /href="\/login"/);
    assert.doesNotMatch(page, /href="\/history/);
    assert.doesNotMatch(page, /aria-labelledby="mypage-activity"/);
    assert.doesNotMatch(page, /href="\/expert\/manage/);
    const memberPage = render(MyPage, {
      memberId: "test",
      role: "USER",
      nickname: "운동 회원",
      profileImageUrl: "/api/auth/me/profile-image",
    });
    assert.match(memberPage, /운동 회원/);
    assert.match(memberPage, /src="\/api\/auth\/me\/profile-image"/);
    assert.equal(
      (memberPage.match(/href="\/history\?tab=learning"/g) ?? []).length,
      1,
    );
    assert.doesNotMatch(memberPage, /href="\/my-learning"/);
    assert.doesNotMatch(memberPage, /href="\/admin\/members"/);
    const adminPage = render(MyPage, { memberId: "admin", role: "ADMIN" });
    assert.match(adminPage, /href="\/admin\/members"/);
    assert.match(adminPage, /href="\/admin\/videos"/);
    assert.doesNotMatch(adminPage, /href="\/admin"/);
    assert.doesNotMatch(adminPage, /href="\/expert\/manage"/);
    assert.doesNotMatch(page, /내 라이브러리|자세 분석하기/);
    assert.doesNotMatch(page, /href="\/(?:library|studio)"/);
    for (const member of [null, { memberId: "test", role: "USER" }]) {
      const header = render(Header, member);
      assert.doesNotMatch(header, />내 학습실<|>내 기록</);
      for (const label of ["홈", "라이브러리", "전문가 찾기", "자세 분석 시연"])
        assert.ok(header.includes(label));
      assert.doesNotMatch(header, />운동 패키지</);
      assert.equal((header.match(/마이페이지/g) ?? []).length, member ? 1 : 0);
      assert.ok(header.includes(member ? "마이페이지 ↗" : "로그인하기 ↗"));
    }
    assert.match(
      render(Header, { memberId: "expert", role: "USER" }, "expert", "ACTIVE"),
      /전문가 콘텐츠 센터/,
    );
    assert.doesNotMatch(
      render(Header, { memberId: "expert", role: "USER" }, "expert", "ACTIVE"),
      /전문가 개인 페이지/,
    );
    assert.doesNotMatch(
      render(
        Header,
        { memberId: "expert", role: "EXPERT" },
        "expert",
        "REVOKED",
      ),
      /전문가 개인 페이지/,
    );
    const adminHeader = render(
      Header,
      { memberId: "admin", role: "ADMIN" },
      "admin",
    );
    for (const label of ["회원 조회", "전문가 신청 심사", "영상 분류"])
      assert.ok(adminHeader.includes(label));
    assert.match(adminHeader, /마이페이지 ↗/);
    for (const label of ["홈", "라이브러리", "전문가 찾기", "자세 분석 시연"])
      assert.ok(!adminHeader.includes(label));
    assert.ok(!adminHeader.includes("전문가 콘텐츠 센터"));
  } finally {
    await vite.close();
  }
});
