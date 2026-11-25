const privatePaths = new Set([
  "/account",
  "/account/sales",
  "/expert/account",
  "/expert/manage",
  "/admin/account",
  "/admin/members",
]);

export function memberReturnPath(candidate) {
  if (typeof candidate !== "string") return "/account";
  return privatePaths.has(candidate) ||
    /^\/admin\/members\/[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(
      candidate,
    )
    ? candidate
    : "/account";
}

export function memberLinks(role, expertAccess = false) {
  const links = [
    { to: "/library", label: "운동 영상 둘러보기" },
    { to: "/history", label: "내 분석 기록" },
    { to: "/account/sales", label: "판매 내역" },
  ];
  if (expertAccess && role !== "ADMIN")
    return [
      { to: "/expert/account", label: "전문가 개인 페이지" },
      { to: "/expert/manage", label: "등록 영상 관리" },
      { to: "/experts", label: "전문가 둘러보기" },
      ...links,
    ];
  if (role === "ADMIN")
    return [
      { to: "/admin/account", label: "관리자 개인 페이지" },
      { to: "/admin/members", label: "회원 조회" },
      ...(expertAccess
        ? [{ to: "/expert/manage", label: "영상·패키지 관리" }]
        : []),
      { to: "/admin", label: "영상 관리" },
      ...links,
    ];
  return links;
}

export const memberRoleNames = {
  USER: "일반회원",
  EXPERT: "전문가",
  ADMIN: "관리자",
};
