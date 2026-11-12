import { apiRequest } from "./apiClient.js";

/**
 * 영상 관련 요청은 차지환의 Spring Boot API만 호출합니다.
 * 전문가 프로필/로그인 정보는 유제훈 담당이므로 이 파일에서는 관리하지 않습니다.
 *
 * 임시 expertId는 로그인 기능이 연결되기 전 로컬 테스트에서만 사용합니다.
 */
export const DEV_EXPERT_ID = "00000000-0000-4000-8000-000000000001";

export const referenceApi = {
  list: (filters = {}, { signal } = {}) => {
    const params = new URLSearchParams();
    if (filters.exerciseId) params.set("exerciseId", filters.exerciseId);
    if (filters.expertId) params.set("expertId", filters.expertId);
    const suffix = params.size ? "?" + params : "";
    return apiRequest("/references" + suffix, { signal });
  },
  get: (id, { signal } = {}) => apiRequest("/references/" + encodeURIComponent(id), { signal }),
  publicVideoUrl: (id) => "/api/references/" + encodeURIComponent(id) + "/video",

  mine: (expertId = DEV_EXPERT_ID) =>
    apiRequest("/experts/me/references?expertId=" + encodeURIComponent(expertId)),

  registerMine: ({ video, title, priceKrw, description, keyPoints, filmingGuide, difficulty, filmingDirection, expertId = DEV_EXPERT_ID }) => {
    const form = new FormData();
    form.append("video", video);
    form.append("title", title);
    form.append("priceKrw", String(priceKrw));
    form.append("expertId", expertId);
    for (const [key, value] of Object.entries({ description, keyPoints, filmingGuide, difficulty, filmingDirection })) {
      if (value) form.append(key, value);
    }
    return apiRequest("/experts/me/references", { method: "POST", body: form });
  },

  updateMine: (id, fields, expertId = DEV_EXPERT_ID) =>
    apiRequest("/experts/me/references/" + encodeURIComponent(id) +
      "?expertId=" + encodeURIComponent(expertId), {
        method: "PATCH",
        body: { ...fields, priceKrw: Number(fields.priceKrw) },
      }),

  deleteMine: (id, expertId = DEV_EXPERT_ID) =>
    apiRequest("/experts/me/references/" + encodeURIComponent(id) +
      "?expertId=" + encodeURIComponent(expertId), { method: "DELETE" }),

  // Vite의 /api 프록시를 거쳐 로컬 서버에서 비디오를 미리 봅니다.
  previewUrl: (id, expertId = DEV_EXPERT_ID) =>
    "/api/experts/me/references/" + encodeURIComponent(id) +
    "/video?expertId=" + encodeURIComponent(expertId),

  feedback: {
    get: (id) => apiRequest("/references/" + encodeURIComponent(id) + "/feedback"),
    review: (id, data) => apiRequest("/references/" + encodeURIComponent(id) + "/feedback/review", { method: "PUT", body: data }),
    comment: (id, value) => apiRequest("/references/" + encodeURIComponent(id) + "/feedback/comments", { method: "POST", body: { body: value } }),
    removeComment: (id, commentId) => apiRequest("/references/" + encodeURIComponent(id) + "/feedback/comments/" + commentId, { method: "DELETE" }),
    like: (id, liked) => apiRequest("/references/" + encodeURIComponent(id) + "/feedback/like?liked=" + liked, { method: "PUT" }),
  },
  adminList: () => apiRequest("/admin/references"),
  adminHide: (id, hidden) =>
    apiRequest("/admin/references/" + encodeURIComponent(id), {
      method: "PATCH", body: { hidden },
    }),
  adminDelete: (id) =>
    apiRequest("/admin/references/" + encodeURIComponent(id), { method: "DELETE" }),
};
