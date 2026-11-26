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
  const { default: ExpertManagePage } = await vite.ssrLoadModule(
    "/src/pages/ExpertManagePage.jsx",
  );
  const { default: PackageManager } = await vite.ssrLoadModule(
    "/src/pages/PackageManager.jsx",
  );
  const { default: MyContentsPage } = await vite.ssrLoadModule(
    "/src/pages/MyContentsPage.jsx",
  );
  const { AuthContext } = await vite.ssrLoadModule(
    "/src/context/authContext.js",
  );
  const member = {
    memberId: "00000000-0000-4000-8000-000000000001",
    role: "EXPERT",
  };

  test("패키지 체크박스와 기존 단일 영상 등록 폼 유지", () => {
    const html = renderToString(
      createElement(
        MemoryRouter,
        null,
        createElement(
          AuthContext.Provider,
          { value: { member } },
          createElement(ExpertManagePage),
        ),
      ),
    );
    assert.match(html, /패키지 상품으로 등록/);
    assert.match(html, /type="checkbox"/);
    assert.doesNotMatch(html, /aria-label="콘텐츠 유형"/);
    assert.match(html, /판매 내역/);
    assert.match(html, /reference-title/);
    assert.match(html, /reference-price/);
    assert.match(html, /콘텐츠 스튜디오/);
    assert.ok(
      html.indexOf("콘텐츠 스튜디오") < html.indexOf("패키지 상품으로 등록"),
      "스튜디오 요약은 패키지 체크박스 위에 있어야 합니다.",
    );
    assert.doesNotMatch(html, /영상 여러 개 등록/);
    assert.doesNotMatch(html, /영상 1개 등록/);
  });

  test("패키지 상품 편집은 하나의 상품에서 영상 추가/순서 변경 지원", () => {
    const html = renderToString(
      createElement(
        MemoryRouter,
        null,
        createElement(
          AuthContext.Provider,
          { value: { member } },
          createElement(PackageManager),
        ),
      ),
    );
    assert.match(html, /패키지 상품 정보/);
    assert.match(html, /패키지 대표 이미지/);
    assert.match(html, /package-cover-input/);
    assert.match(html, /aria-label="패키지 영상 시트"/);
    assert.match(html, /role="tab"/);
    assert.match(html, /\+ 영상 추가/);
    assert.match(html, /1번째 영상/);
    assert.match(html, /패키지 상품 임시저장/);
    assert.match(html, /영상 제목/);
    assert.match(html, /운동명/);
    assert.match(html, /영상 파일을 이곳에 끌어다 놓으세요/);
    assert.match(html, /촬영 방향/);
  });

  test("내 컨텐츠 메뉴에서 등록된 컨텐츠와 패키지를 구분해 표시", () => {
    const html = renderToString(
      createElement(
        AuthContext.Provider,
        { value: { member } },
        createElement(MyContentsPage),
      ),
    );
    assert.match(html, /등록된 컨텐츠 목록/);
    assert.match(html, /등록된 컨텐츠/);
    assert.doesNotMatch(html, /단일 상품 목록/);
  });
} finally {
  await vite.close();
}
