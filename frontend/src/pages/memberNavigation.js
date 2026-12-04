export const expertProfileEditorPath = "/expert/manage/profile";
export const expertApplicationsPath = "/admin/expert-applications";
export const expertCenterTabs = ["content", "videos", "sales", "profile"];
const historyTabs = ["analysis", "growth", "comparison", "learning"];

const privatePaths = new Set([
  "/mypage",
  "/history",
  "/my-learning",
  expertProfileEditorPath,
  "/account/sales",
  "/expert/manage",
  "/admin",
  "/admin/members",
  "/admin/videos",
  expertApplicationsPath,
]);

const memberIdPattern =
  "[a-f\\d]{8}-[a-f\\d]{4}-[a-f\\d]{4}-[a-f\\d]{4}-[a-f\\d]{12}";
const memberId = new RegExp("^" + memberIdPattern + "$", "i");
const detailPath = new RegExp(
  "^/(?:admin/(?:members|expert-applications)|videos|packages|checkout|payments/kakaopay)/" +
    memberIdPattern +
    "$",
  "i",
);

export function isLoginReturnId(value) {
  return (
    typeof value === "string" && value.length === 36 && memberId.test(value)
  );
}

export function getAnalysisVideoReturnPath(referenceId, candidate) {
  if (!isLoginReturnId(referenceId)) return "/library";
  const videoPath = "/videos/" + referenceId;
  if (candidate === videoPath) return videoPath;
  if (typeof candidate !== "string") return videoPath;
  const packagePath = candidate.match(
    new RegExp(
      "^/packages/(" +
        memberIdPattern +
        ")\\?videoId=(" +
        memberIdPattern +
        ")$",
      "i",
    ),
  );
  if (
    packagePath &&
    isLoginReturnId(packagePath[1]) &&
    packagePath[2].toLowerCase() === referenceId.toLowerCase()
  ) {
    return candidate;
  }
  return videoPath;
}

export function memberReturnPath(candidate) {
  if (typeof candidate !== "string") return "/mypage";
  const [path, query, extra] = candidate.split("?");
  if (extra !== undefined || /[\\#\s]/.test(candidate)) return "/mypage";
  if (
    query === undefined &&
    (privatePaths.has(path) || detailPath.test(path) || path === "/compare")
  ) {
    return path;
  }
  if (!query) return "/mypage";
  const params = new URLSearchParams(query);
  if (
    new RegExp("^/payments/kakaopay/" + memberIdPattern + "$", "i").test(path)
  ) {
    const keys = [...params.keys()];
    const result = params.get("result");
    if (
      new Set(keys).size !== keys.length ||
      keys.some((key) => !["state", "result", "pg_token"].includes(key)) ||
      !isLoginReturnId(params.get("state")) ||
      !["success", "cancel", "fail"].includes(result) ||
      (result === "success"
        ? !/^[^\u0000-\u0020\u007f]{1,1000}$/.test(params.get("pg_token") || "")
        : params.has("pg_token"))
    )
      return "/mypage";
    return path + "?" + params.toString();
  }
  const tab = params.get("tab");
  if (
    params.size === 1 &&
    ((path === "/history" && historyTabs.includes(tab)) ||
      ((path === "/expert/manage" || path === expertProfileEditorPath) &&
        expertCenterTabs.includes(tab)))
  )
    return path + "?" + params.toString();
  if (
    path === "/report" &&
    params.size === 1 &&
    isLoginReturnId(params.get("analysisId"))
  ) {
    return "/report?" + params.toString();
  }
  if (path !== "/compare") return "/mypage";
  const keys = [...params.keys()];
  const mode = params.get("mode");
  const referenceId = params.get("referenceId");
  const returnTo = params.get("returnTo");
  if (
    keys.some(
      (key) => !["referenceId", "mode", "analysisId", "returnTo"].includes(key),
    ) ||
    new Set(keys).size !== keys.length ||
    !isLoginReturnId(referenceId) ||
    (mode !== null && mode !== "COMMON_COMPARISON" && mode !== "PRECISION") ||
    (params.has("analysisId") && !isLoginReturnId(params.get("analysisId"))) ||
    (returnTo !== null &&
      getAnalysisVideoReturnPath(referenceId, returnTo) !== returnTo)
  )
    return "/mypage";

  return "/compare?" + params.toString();
}

export function loginCancelPath(candidate) {
  const safe = memberReturnPath(candidate);
  return /^\/(?:compare(?:\?|$)|history(?:\?|$)|videos\/|packages\/|checkout\/)/.test(
    safe,
  )
    ? safe
    : "/";
}

export function memberWorkspaces(role, qualificationStatus) {
  return [
    "user",
    ...(qualificationStatus === "ACTIVE" ? ["expert"] : []),
    ...(role === "ADMIN" ? ["admin"] : []),
  ];
}

export function activateWorkspace(next, availableWorkspaces, setRole) {
  if (!availableWorkspaces.includes(next)) return false;
  setRole(next);
  return true;
}

export function memberLinks(
  role,
  expertAccess = false,
  salesAccess = expertAccess,
) {
  if (role === "ADMIN") {
    return [
      { to: "/admin/members", label: "회원 조회" },
      { to: expertApplicationsPath, label: "전문가 신청 심사" },
      ...(expertAccess
        ? [{ to: "/expert/manage", label: "전문가 콘텐츠 센터" }]
        : []),
      ...(salesAccess ? [{ to: "/account/sales", label: "판매 내역" }] : []),
      { to: "/admin/videos", label: "영상 분류" },
    ];
  }

  const links = [
    { to: "/library", label: "운동 영상 둘러보기" },
    { to: "/history", label: "내 분석 기록" },
    ...(salesAccess ? [{ to: "/account/sales", label: "판매 내역" }] : []),
  ];

  if (expertAccess) {
    return [
      { to: "/expert/manage", label: "전문가 콘텐츠 센터" },
      { to: "/experts", label: "전문가 둘러보기" },
      ...links,
    ];
  }

  return links;
}

export const memberRoleNames = {
  USER: "일반회원",
  EXPERT: "전문가",
  ADMIN: "관리자",
};
