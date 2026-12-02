/**
 * 페이지 렌더링 기본 검사.
 * 브라우저를 띄우지 않고 모든 React 페이지를 서버 렌더링해 문법/누락 변수를 확인합니다.
 * 클릭·카메라 권한 등 실제 브라우저 동작은 별도 수동 확인이 필요합니다.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";

const routes = [
  ["/", "움직임을 보고"],
  ["/library", "라이브러리"],
  ["/videos/00000000-0000-4000-8000-000000000003", "영상을 불러오는 중입니다."],
  ["/exercises/0", "푸시업"],
  ["/exercises/1", "스쿼트"],
  ["/exercises/2", "플랭크"],
  ["/studio", "자체 학습 AI 자세 분석"],
  ["/studio/pushup-lab", "__STUDIO_REDIRECT__"],
  ["/compare", "전문가 영상과 내 동작 비교"],
  [
    "/report?analysisId=00000000-0000-4000-8000-000000000011",
    "운동 분석 리포트",
  ],
  ["/precision", "__PRECISION_REDIRECT__"],
  ["/report", "스쿼트 운동 분석 결과"],
  ["/experts", "전문가 찾기"],
  ["/login", "로그인"],
  ["/signup", "회원가입"],
  ["/account", "__ACCOUNT_REDIRECT__"],
  ["/account/sales", "회원 정보를 확인하고 있습니다."],
  ["/expert/account", "__ACCOUNT_REDIRECT__"],
  ["/admin/account", "__ACCOUNT_REDIRECT__"],
  ["/admin/members", "회원 정보를 확인하고 있습니다."],
  ["/admin/expert-applications", "회원 정보를 확인하고 있습니다."],
  [
    "/admin/expert-applications/00000000-0000-4000-8000-000000000003",
    "회원 정보를 확인하고 있습니다.",
  ],
  [
    "/admin/members/00000000-0000-4000-8000-000000000003",
    "회원 정보를 확인하고 있습니다.",
  ],
  [
    "/experts/00000000-0000-4000-8000-000000000003",
    "공개 프로필을 불러오는 중입니다.",
  ],
  ["/expert/manage", "회원 정보를 확인하고 있습니다."],
  ["/expert/manage/profile", "회원 정보를 확인하고 있습니다."],
  [
    "/packages/00000000-0000-4000-8000-000000000007",
    "패키지를 불러오는 중입니다.",
  ],
  ["/my-learning", "회원 정보를 확인하고 있습니다."],
  ["/history", "내 운동 기록"],
  ["/mypage", "<h1>마이페이지</h1>"],
  [
    "/checkout/00000000-0000-4000-8000-000000000003",
    "구매 정보를 확인하고 있습니다",
  ],
  ["/admin", "회원 정보를 확인하고 있습니다."],
  ["/admin/videos", "회원 정보를 확인하고 있습니다."],
  ["/not-a-real-page", "페이지를 찾을 수 없어요"],
];

const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
});
let failed = 0;

try {
  // Vite가 JSX와 스타일 import를 변환한 모듈을 가져옵니다.
  const { default: App } = await vite.ssrLoadModule("/src/App.jsx");
  const appSource = readFileSync(
    new URL("../src/App.jsx", import.meta.url),
    "utf8",
  );
  const studioSource = readFileSync(
    new URL("../src/pages/StudioPage.jsx", import.meta.url),
    "utf8",
  );
  const myPageSource = readFileSync(
    new URL("../src/pages/MyPage.jsx", import.meta.url),
    "utf8",
  );
  const memberNavigationSource = readFileSync(
    new URL("../src/pages/memberNavigation.js", import.meta.url),
    "utf8",
  );
  const siteHeaderSource = readFileSync(
    new URL("../src/components/layout/SiteHeader.jsx", import.meta.url),
    "utf8",
  );
  const pushupEnginePanelSource = readFileSync(
    new URL("../src/pages/StudioPushupEnginePanel.jsx", import.meta.url),
    "utf8",
  );
  const { default: StatusView } = await vite.ssrLoadModule(
    "/src/components/errors/StatusView.jsx",
  );
  if (
    appSource.includes('import AdminPage from "./pages/AdminPage.jsx"') ||
    !appSource.includes('<Navigate to="/mypage#admin" replace />') ||
    !myPageSource.includes('id="admin"')
  ) {
    failed += 1;
    console.error("FAIL admin overview is not integrated into the mypage hub");
  } else {
    console.log(
      "PASS admin overview redirects to the mypage management section",
    );
  }
  if (
    !appSource.includes('path="/admin/videos"') ||
    !memberNavigationSource.includes(
      '{ to: "/admin/videos", label: "영상 분류" }',
    ) ||
    !siteHeaderSource.includes('activeRole === "admin" ? (') ||
    !siteHeaderSource.includes('path("/admin/members")') ||
    !siteHeaderSource.includes("path(expertApplicationsPath)") ||
    !siteHeaderSource.includes('path("/admin/videos")')
  ) {
    failed += 1;
    console.error(
      "FAIL admin header does not expose all three dedicated work routes",
    );
  } else {
    console.log(
      "PASS admin header exposes only the three dedicated management routes",
    );
  }
  for (const [status, expected] of [
    [403, "접근 권한이 없어요"],
    [502, "서버 연결이 원활하지 않아요"],
    [503, "서비스를 잠시 이용할 수 없어요"],
  ]) {
    const html = renderToString(
      createElement(MemoryRouter, null, createElement(StatusView, { status })),
    );
    if (!html.includes(expected)) {
      failed += 1;
      console.error("FAIL error", status);
    } else {
      console.log("PASS error", status);
    }
  }
  for (const [path, expected] of routes) {
    try {
      const tree = createElement(
        MemoryRouter,
        { initialEntries: [path] },
        createElement(App),
      );
      const html = renderToString(tree);
      if (expected === "__STUDIO_REDIRECT__") {
        const routeStart = appSource.indexOf('path="/studio/pushup-lab"');
        const routeSource = appSource.slice(routeStart, routeStart + 180);
        if (
          routeStart < 0 ||
          !routeSource.includes('to="/studio"') ||
          appSource.includes("StudioPushupLabPage")
        )
          throw new Error("푸시업 연구실이 별도 화면으로 분리되어 있습니다.");
        console.log("PASS redirect", path);
        continue;
      }
      if (expected === "__PRECISION_REDIRECT__") {
        const routeStart = appSource.indexOf('path="/precision"');
        const routeSource = appSource.slice(routeStart, routeStart + 140);
        if (
          routeStart < 0 ||
          !routeSource.includes('element={<Navigate to="/studio" replace />}')
        )
          throw new Error(
            "기존 정밀 분석 경로가 시연 화면으로 이동하지 않습니다.",
          );
        console.log("PASS redirect", path);
        continue;
      }
      if (expected === "__ACCOUNT_REDIRECT__") {
        const routeStart = appSource.indexOf(`path="${path}"`);
        const routeSource = appSource.slice(routeStart, routeStart + 160);
        if (
          routeStart < 0 ||
          !routeSource.includes(
            'element={<Navigate to="/mypage" replace />}',
          ) ||
          html.includes("회원 정보를 확인하고 있습니다.")
        )
          throw new Error("공통 계정 설정으로 이동하는 경로가 아닙니다.");
        console.log("PASS redirect", path);
        continue;
      }
      if (!html.includes(expected))
        throw new Error("기대 문구 누락: " + expected);
      if (
        path === "/studio" &&
        (!html.includes("자체 AI 자세 분석 시작") ||
          !html.includes("영상 파일 선택") ||
          !html.includes("카메라로 촬영") ||
          !html.includes("02</span> XGBoost 모델 상태") ||
          !studioSource.includes("setPushupEngineSelected(") ||
          !studioSource.includes('exercise.code === "PUSHUP"') ||
          !studioSource.includes("pushupEngineActive ? (") ||
          !studioSource.includes("<StudioPushupEnginePanel") ||
          !pushupEnginePanelSource.includes('fetch(ENGINE + "/model-status"') ||
          !pushupEnginePanelSource.includes("YOLO26n + kinematic8") ||
          pushupEnginePanelSource.includes('id="pushup-lab"') ||
          html.includes("02</span> 기준 영상") ||
          html.includes("전문가 동작 영상 선택") ||
          html.includes("공통 동작 비교 / 정밀 분석"))
      )
        throw new Error("시연 화면의 기준 영상·썸네일·촬영 UI 조건 불충족");
      if (
        path === "/mypage" &&
        (!html.includes("로그인 상태를 확인하고 있습니다.") ||
          html.includes('href="/my-learning"') ||
          html.includes('href="/account/sales"'))
      )
        throw new Error("인증 확인 전 마이페이지 메뉴 표시가 올바르지 않음");
      console.log("PASS", path);
    } catch (error) {
      failed += 1;
      console.error("FAIL", path, error.message);
    }
  }
} finally {
  await vite.close();
}

console.log("\n검사 결과:", routes.length - failed, "성공 /", failed, "실패");
if (failed) process.exitCode = 1;
