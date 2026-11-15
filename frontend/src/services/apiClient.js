/**
 * Shared Spring Boot API client.
 * The auth/session contract is maintained by the account owner; this module only
 * forwards the session cookie and the required same-origin mutation header.
 *
 * Set VITE_API_BASE_URL=/api to override the local API prefix.
 * Do not set Content-Type for FormData; the browser supplies its multipart boundary.
 */
const BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiRequest(path, { method = "GET", body, signal } = {}) {
  const isForm = body instanceof FormData;
  const headers =
    isForm || body == null ? {} : { "Content-Type": "application/json" };
  if (method !== "GET") headers["X-MotionBook-Auth"] = "1";

  const response = await fetch(BASE_URL + path, {
    method,
    headers,
    credentials: "same-origin",
    body: body == null ? undefined : isForm ? body : JSON.stringify(body),
    signal,
  });

  if (response.status === 204) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.message ?? "요청 처리 중 오류가 발생했습니다.",
    );
  }
  return payload;
}
