import { apiRequest } from "./apiClient.js";
import { memberRequest } from "./memberClient.js";

export const profileApi = {
  nickname: (nickname) =>
    memberRequest("/auth/me/profile", { method: "PATCH", body: { nickname } }),
  image: (image) => {
    const body = new FormData();
    body.append("image", image);
    return apiRequest("/auth/me/profile-image", { method: "PUT", body });
  },
  deleteImage: () =>
    memberRequest("/auth/me/profile-image", { method: "DELETE" }),
  password: (currentPassword, newPassword) =>
    memberRequest("/auth/me/password", {
      method: "POST",
      body: { currentPassword, newPassword },
    }),
};
export function nicknameError(value) {
  const normalized = value.trim().normalize("NFC");
  if (
    [...normalized].length < 2 ||
    [...normalized].length > 30 ||
    /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\u034f\u3164\uffa0\u115f\u1160]/u.test(
      normalized,
    )
  )
    return "닉네임은 2~30자로 입력하고 보이지 않는 문자는 제외해 주세요.";
  return "";
}
export function imageError(file) {
  if (!file) return "프로필 사진을 선택해 주세요.";
  if (!["image/jpeg", "image/png"].includes(file.type))
    return "JPEG 또는 PNG 사진을 선택해 주세요.";
  if (!file.size || file.size > 2 * 1024 * 1024)
    return "프로필 사진은 비어 있지 않은 2 MiB 이하 파일이어야 해요.";
  return "";
}
export function passwordError(current, next, confirmation) {
  if (
    !current ||
    !next ||
    current.length > 128 ||
    next.length < 8 ||
    next.length > 128
  )
    return "현재 비밀번호를 입력하고 새 비밀번호는 8~128자로 입력해 주세요.";
  if (next !== confirmation) return "새 비밀번호 확인이 일치하지 않아요.";
  return "";
}
export function profileError(error) {
  if (error?.status === 401)
    return "로그인이 만료됐어요. 다시 로그인해 주세요.";
  if (error?.status === 429)
    return "비밀번호 확인 요청이 많아요. 5분 후 다시 시도해 주세요.";
  if (error?.status === 409)
    return "다른 비밀번호 변경이 먼저 완료됐어요. 다시 로그인해 주세요.";
  if (error?.status === 503 || !error?.status)
    return "회원 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.";
  return error.message || "변경하지 못했어요. 입력 내용을 확인해 주세요.";
}
