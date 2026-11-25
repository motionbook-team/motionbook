export const expertProfileEditorPath = "/expert/manage/profile";

const privatePaths = new Set([
  "/mypage",
  expertProfileEditorPath,
  "/account",
  "/account/sales",
  "/expert/account",
  "/expert/manage",
  "/admin/account",
  "/admin/members",
]);

const memberIdPattern =
  "[a-f\\d]{8}-[a-f\\d]{4}-[a-f\\d]{4}-[a-f\\d]{4}-[a-f\\d]{12}";
const memberId = new RegExp("^" + memberIdPattern + "$", "i");
const detailPath = new RegExp(
  "^/(?:admin/members|videos|packages|checkout)/" + memberIdPattern + "$",
  "i",
);

export function isLoginReturnId(value) {
  return (
    typeof value === "string" && value.length === 36 && memberId.test(value)
  );
}

export function memberReturnPath(candidate) {
  if (typeof candidate !== "string") return "/account";
  const [path, query, extra] = candidate.split("?");
  if (extra !== undefined || /[\\#\s]/.test(candidate)) return "/account";
  if (
    query === undefined &&
    (privatePaths.has(path) || detailPath.test(path) || path === "/compare")
  ) {
    return path;
  }
  if (!query) return "/account";
  const params = new URLSearchParams(query);
  if (
    path === "/report" &&
    params.size === 1 &&
    isLoginReturnId(params.get("analysisId"))
  ) {
    return "/report?" + params.toString();
  }
  if (path !== "/compare") return "/account";
  const keys = [...params.keys()];
  const mode = params.get("mode");
  if (
    keys.some((key) => !["referenceId", "mode", "analysisId"].includes(key)) ||
    new Set(keys).size !== keys.length ||
    !isLoginReturnId(params.get("referenceId")) ||
    (mode !== null && mode !== "COMMON_COMPARISON" && mode !== "PRECISION") ||
    (params.has("analysisId") && !isLoginReturnId(params.get("analysisId")))
  )
    return "/account";

  return "/compare?" + params.toString();
}

export function loginCancelPath(candidate) {
  const safe = memberReturnPath(candidate);
  return /^\/(?:compare(?:\?|$)|videos\/|packages\/|checkout\/)/.test(safe)
    ? safe
    : "/";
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
