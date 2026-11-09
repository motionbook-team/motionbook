import { apiRequest } from "./apiClient.js";

/**
 * 사용자 영상 → 분석 요청 → 상태/결과 조회 규격 초안.
 * 서버/YOLO 미구현 상태이므로 현재 StudioPage는 이 함수를 호출하지 않습니다.
 * referenceId와 video의 필드명은 B·C가 공동 합의해야 합니다.
 */
export const analysisApi = {
  submit: ({ referenceId, video }) => {
    const form = new FormData();
    form.append("referenceId", String(referenceId));
    form.append("video", video);
    return apiRequest("/analyses", { method: "POST", body: form });
  },
  status: (analysisId, { signal } = {}) =>
    apiRequest("/analyses/" + encodeURIComponent(analysisId) + "/status", {
      signal,
    }),
  result: (analysisId, { signal } = {}) =>
    apiRequest("/analyses/" + encodeURIComponent(analysisId) + "/result", {
      signal,
    }),
  mine: ({ signal } = {}) => apiRequest("/analyses", { signal }),
};
