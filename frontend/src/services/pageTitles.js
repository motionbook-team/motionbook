const routeTitles = {
  "/": "홈",
  "/library": "라이브러리",
  "/login": "로그인",
  "/signup": "회원가입",
  "/account": "내 계정",
  "/account/sales": "판매 내역",
  "/expert/account": "전문가 계정",
  "/admin/account": "관리자 계정",
  "/admin/members": "회원 관리",
  "/compare": "전문가 영상과 내 동작 비교",
  "/studio": "AI 자세 분석",
  "/studio/pushup-lab": "푸시업 자세 연구",
  "/studio/pushup-report": "푸시업 분석 결과",
  "/precision": "AI 자세 분석",
  "/report": "운동 분석 리포트",
  "/experts": "전문가 찾기",
  "/expert/manage": "콘텐츠 관리",
  "/my-learning": "구매한 콘텐츠",
  "/admin": "관리자 화면",
  "/mypage": "마이페이지",
};

const dynamicRoutes = [
  [/^\/videos\/[^/]+$/, "영상 상세"],
  [/^\/packages\/[^/]+$/, "패키지 상세"],
  [/^\/exercises\/[^/]+$/, "운동 상세"],
  [/^\/experts\/[^/]+$/, "전문가 상세"],
  [/^\/admin\/members\/[^/]+$/, "회원 상세"],
  [/^\/checkout\/[^/]+$/, "콘텐츠 구매"],
];

export function getPageTitle(pathname, search = "") {
  const path = pathname !== "/" ? pathname.replace(/\/+$/, "") : "/";
  let title;
  if (path === "/history") {
    const params = new URLSearchParams(search);
    title =
      params.get("tab") === "learning" ? "구매한 콘텐츠" : "운동 분석 기록";
  } else {
    title =
      routeTitles[path] ??
      dynamicRoutes.find(([pattern]) => pattern.test(path))?.[1] ??
      "페이지를 찾을 수 없음";
  }
  return title + " | MotionBook";
}
