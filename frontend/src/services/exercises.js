import { apiRequest } from "./apiClient.js";

/**
 * B 담당: 운동 라이브러리와 운동 상세 조회.
 * 백엔드 GET /api/exercises 규격과 ID를 합의한 후 페이지의 demoData를 교체합니다.
 */
export const exerciseApi = {
  list: ({ signal } = {}) => apiRequest("/exercises", { signal }),
  get: (exerciseId, { signal } = {}) =>
    apiRequest("/exercises/" + encodeURIComponent(exerciseId), { signal }),
};
