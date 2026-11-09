import { apiRequest } from "./apiClient.js";

/**
 * 전문가 기준 영상 조회·등록 계약 초안.
 * 조회 화면은 B, 전문가 등록 화면은 A가 관리하더라도 같은 referenceId를 사용합니다.
 */
export const referenceApi = {
  list: (filters = {}, { signal } = {}) => {
    const query = new URLSearchParams();
    if (filters.exerciseId != null) query.set("exerciseId", filters.exerciseId);
    if (filters.expertId != null) query.set("expertId", filters.expertId);
    const suffix = query.size ? "?" + query.toString() : "";
    return apiRequest("/references" + suffix, { signal });
  },
  get: (referenceId, { signal } = {}) =>
    apiRequest("/references/" + encodeURIComponent(referenceId), { signal }),
  // video는 File 객체. 본문 규격은 API_SPEC.md의 multipart 계약 초안을 따릅니다.
  registerMine: ({ video, exerciseId, title, priceKrw }) => {
    const form = new FormData();
    form.append("video", video);
    form.append("exerciseId", String(exerciseId));
    form.append("title", title);
    form.append("priceKrw", String(priceKrw));
    return apiRequest("/experts/me/references", { method: "POST", body: form });
  },
};
