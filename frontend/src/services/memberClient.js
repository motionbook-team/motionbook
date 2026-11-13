import { ApiError } from "./apiClient.js";

const baseUrl = import.meta.env.VITE_API_BASE_URL || "/api";

// A-owned opt-in client; existing B/C request functions stay unchanged.
export async function memberRequest(
  path,
  { method = "GET", body, signal } = {},
) {
  const headers = { "X-MotionBook-Auth": "1" };
  if (body) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch(baseUrl + path, {
      method,
      headers,
      credentials: "same-origin",
      cache: "no-store",
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError(
      503,
      "회원 서비스에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.",
    );
  }
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.message || "요청을 완료하지 못했습니다. 다시 시도해 주세요.",
    );
  }
  if (payload == null)
    throw new ApiError(503, "응답을 확인하지 못했습니다. 다시 시도해 주세요.");
  return payload;
}
