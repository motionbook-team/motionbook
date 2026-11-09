/**
 * 모든 Spring Boot 요청이 지나가는 공통 함수입니다.
 *
 * 현재 화면은 services/를 호출하지 않는 오프라인 시연 모드입니다.
 * 서버 연결 작업을 시작할 때만 각 페이지에서 아래 서비스 함수를 불러오세요.
 *
 * .env에 VITE_API_BASE_URL=/api 를 지정할 수 있습니다.
 * multipart/form-data는 브라우저가 boundary를 자동 부여하므로 Content-Type을 지정하지 않습니다.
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
  const response = await fetch(BASE_URL + path, {
    method,
    headers,
    body: body == null ? undefined : isForm ? body : JSON.stringify(body),
    signal,
    // TODO(A): 로그인 방식이 확정되면 쿠키 또는 Bearer 토큰 전달 규칙을 여기에 통합합니다.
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
