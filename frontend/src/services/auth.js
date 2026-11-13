import { ApiError } from "./apiClient.js";
import { memberRequest } from "./memberClient.js";

async function authRequest(path, options) {
  const member = await memberRequest("/auth" + path, options);
  if (member === null) return null;
  if (!member.memberId || !member.email || !member.role) {
    throw new ApiError(
      503,
      "회원 정보를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.",
    );
  }
  return member;
}

export const authApi = {
  signup: (credentials) =>
    authRequest("/signup", { method: "POST", body: credentials }),
  login: (credentials) =>
    authRequest("/login", { method: "POST", body: credentials }),
  me: ({ signal } = {}) => authRequest("/me", { signal }),
  account: (role, { signal } = {}) =>
    authRequest("/account/" + role, { signal }),
  logout: () => authRequest("/logout", { method: "POST" }),
};
