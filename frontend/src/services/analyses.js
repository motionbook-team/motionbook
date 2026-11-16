import { apiRequest } from "./apiClient.js";

/**
 * 전문가 기준 영상에 대한 공통 비교 분석 요청과 공용 결과 조회 API입니다.
 * 정밀 분석 제출은 precisionAnalysisApi를 사용하며 결과 조회는 공유합니다.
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
  details: (analysisId, { signal } = {}) =>
    apiRequest("/analyses/" + encodeURIComponent(analysisId) + "/details", {
      signal,
    }),
  result: (analysisId, { signal } = {}) =>
    apiRequest("/analyses/" + encodeURIComponent(analysisId) + "/result", {
      signal,
    }),
  mine: ({ signal } = {}) => apiRequest("/analyses", { signal }),
};

export const studioDemoApi = {
  listReferences: ({ signal } = {}) =>
    apiRequest("/studio/demo-references", { signal }),
  videoUrl: (exerciseId) =>
    "/api/studio/demo-references/" + encodeURIComponent(exerciseId) + "/video",
  submit: ({ exerciseId, video }) => {
    const form = new FormData();
    form.append("exerciseId", String(exerciseId));
    form.append("video", video);
    return apiRequest("/studio/precision-analyses", {
      method: "POST",
      body: form,
    });
  },
};

export const studioModelApi = {
  models: ({ signal } = {}) => apiRequest("/studio/models", { signal }),
  submit: ({ exerciseId, video }) => {
    const form = new FormData();
    form.append("exerciseId", String(exerciseId));
    form.append("video", video);
    return apiRequest("/studio/model-analyses", { method: "POST", body: form });
  },
};

export const precisionAnalysisApi = {
  submit: ({ referenceId, video }) => {
    const form = new FormData();
    form.append("referenceId", String(referenceId));
    form.append("video", video);
    return apiRequest("/precision-analyses", { method: "POST", body: form });
  },
};
