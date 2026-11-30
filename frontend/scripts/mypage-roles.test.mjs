import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";

test("일반 회원, 승인 전문가, 관리자는 같은 마이페이지 구조를 사용한다", async () => {
  const vite = await createServer({
    configFile: false,
    oxc: { jsx: { runtime: "automatic" } },
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: "custom",
  });
  try {
    const [
      { default: MyPage },
      { AuthContext },
      { ExpertQualificationContext },
    ] = await Promise.all([
      vite.ssrLoadModule("/src/pages/MyPage.jsx"),
      vite.ssrLoadModule("/src/context/authContext.js"),
      vite.ssrLoadModule("/src/context/expertQualificationContext.js"),
    ]);

    function render(role, qualification) {
      const member = {
        memberId: "00000000-0000-4000-8000-000000000001",
        role,
        nickname: "테스트 회원",
      };
      return renderToStaticMarkup(
        createElement(
          MemoryRouter,
          null,
          createElement(
            AuthContext.Provider,
            {
              value: {
                member,
                loading: false,
                error: null,
                expire() {},
              },
            },
            createElement(
              ExpertQualificationContext.Provider,
              {
                value: {
                  summary: qualification,
                  loading: false,
                  error: null,
                  refresh() {},
                },
              },
              createElement(MyPage),
            ),
          ),
        ),
      );
    }

    const commonHeadings = [
      "마이페이지",
      "회원 정보",
      "내 활동 요약",
      "운동 분석",
      "구매 콘텐츠",
      "완료 분석",
      "최근 운동 활동",
      "최근 구매 콘텐츠",
      "전문가 활동",
    ];
    const user = render("USER", {
      qualificationStatus: "NONE",
      latestApplication: null,
    });
    const expert = render("USER", {
      qualificationStatus: "ACTIVE",
      latestApplication: {
        applicationId: "application-1",
        status: "APPROVED",
      },
    });
    const admin = render("ADMIN", {
      qualificationStatus: "NONE",
      latestApplication: null,
    });

    for (const markup of [user, expert, admin]) {
      for (const heading of commonHeadings) {
        assert.ok(markup.includes(heading), "공통 화면에 " + heading + " 표시");
      }
      assert.equal((markup.match(/summaryCard/g) ?? []).length, 3);
      assert.equal((markup.match(/activityPanel/g) ?? []).length, 2);
      assert.equal((markup.match(/expertPanel/g) ?? []).length, 1);
      assert.match(markup, /닉네임 수정/);
      assert.match(markup, /비밀번호 변경/);
      assert.match(markup, /로그아웃/);
    }

    assert.match(user, /일반회원/);
    assert.match(user, /전문가 자격 없음/);
    assert.match(user, /전문가 활동 신청/);
    assert.doesNotMatch(user, /전문가 콘텐츠 센터/);
    assert.doesNotMatch(user, /운영 관리/);

    assert.match(expert, /전문가 회원/);
    assert.doesNotMatch(expert, /일반회원/);
    assert.match(expert, /활동 가능/);
    assert.match(expert, /전문가 콘텐츠 센터/);
    assert.match(expert, /공개 프로필 편집/);
    assert.match(expert, /과거 판매 기록/);
    assert.doesNotMatch(expert, /운영 관리/);

    const css = readFileSync(
      new URL("../src/pages/MyPage.module.css", import.meta.url),
      "utf8",
    );
    assert.match(
      css,
      /\.grid\.expertGrid\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/s,
    );

    assert.match(admin, /관리자/);
    assert.match(admin, /전문가 자격 없음/);
    assert.match(admin, /운영 관리/);
    assert.match(admin, /로그아웃/);
    assert.doesNotMatch(admin, /관리자 개인 페이지/);
    assert.match(admin, /회원 조회/);
    assert.match(admin, /전문가 신청 심사/);
    assert.match(admin, /영상 분류/);
    assert.match(admin, /id="admin"/);
    assert.doesNotMatch(admin, /href="\/admin"/);
  } finally {
    await vite.close();
  }
});

test("전문가 자격 조회 실패도 공통 영역과 관리자 메뉴를 유지한다", async () => {
  const vite = await createServer({
    configFile: false,
    oxc: { jsx: { runtime: "automatic" } },
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: "custom",
  });
  try {
    const [
      { default: MyPage },
      { AuthContext },
      { ExpertQualificationContext },
    ] = await Promise.all([
      vite.ssrLoadModule("/src/pages/MyPage.jsx"),
      vite.ssrLoadModule("/src/context/authContext.js"),
      vite.ssrLoadModule("/src/context/expertQualificationContext.js"),
    ]);
    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(
          AuthContext.Provider,
          {
            value: {
              member: {
                memberId: "00000000-0000-4000-8000-000000000002",
                role: "ADMIN",
                nickname: "관리자",
              },
              loading: false,
              error: null,
              expire() {},
            },
          },
          createElement(
            ExpertQualificationContext.Provider,
            {
              value: {
                summary: undefined,
                loading: false,
                error: new Error("회원 서비스에 연결할 수 없습니다."),
                refresh() {},
              },
            },
            createElement(MyPage),
          ),
        ),
      ),
    );
    assert.match(markup, /전문가 활동/);
    assert.match(markup, /조회 실패/);
    assert.match(markup, /전문가 자격 정보를 불러오지 못했습니다/);
    assert.match(markup, /다시 시도/);
    assert.match(markup, /운영 관리/);
    assert.match(markup, /로그아웃/);
    assert.doesNotMatch(markup, /관리자 개인 페이지/);
    assert.doesNotMatch(markup, /회원 서비스에 연결할 수 없습니다/);
  } finally {
    await vite.close();
  }
});
