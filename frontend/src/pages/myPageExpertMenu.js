import { expertProfileEditorPath } from "./memberNavigation.js";

const sales = { to: "/account/sales", label: "과거 판매 기록" };

const expertMenus = {
  ACTIVE: {
    status: "활동 가능",
    links: [
      { to: "/expert/manage", label: "전문가 콘텐츠 센터" },
      { to: expertProfileEditorPath, label: "공개 프로필 편집" },
      sales,
    ],
  },
  REVOKED: {
    status: "전문가 자격 취소",
    description: "과거 판매 기록은 읽기 전용으로 확인할 수 있습니다.",
    links: [sales],
  },
  PENDING: {
    status: "전문가 신청 심사 중",
    description: "심사가 완료되면 이곳에서 자격 상태를 확인할 수 있습니다.",
  },
  REJECTED: {
    status: "재심사 신청 가능",
    description:
      "기존 거절 이력은 보존됩니다. 새 신청을 접수해 전문가 심사를 다시 요청할 수 있습니다.",
    canApply: true,
  },
  NONE: {
    status: "전문가 자격 없음",
    canApply: true,
  },
  UNAVAILABLE: {
    status: "전문가 자격을 확인할 수 없습니다.",
  },
};

export function myPageExpertMenu(summary) {
  const qualification = summary?.qualificationStatus;
  if (qualification === "ACTIVE" || qualification === "REVOKED") {
    return expertMenus[qualification];
  }
  if (qualification !== "NONE") return expertMenus.UNAVAILABLE;
  const application = summary.latestApplication?.status;
  if (application === "PENDING" || application === "REJECTED") {
    return expertMenus[application];
  }
  return summary.latestApplication == null
    ? expertMenus.NONE
    : expertMenus.UNAVAILABLE;
}
