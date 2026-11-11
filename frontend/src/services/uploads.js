import { apiRequest } from "./apiClient.js";

/**
 * 사용자 영상 파일만 저장합니다.
 * 현재는 YOLO 분석 서버가 미연결이므로 분석 점수를 만들어 표시하지 않습니다.
 */
export const uploadApi = {
  save: (video, exerciseId) => {
    const form = new FormData();
    form.append("video", video);
    form.append("exerciseId", exerciseId);
    return apiRequest("/uploads", { method: "POST", body: form });
  },

  // 업로드한 파일이 서버에 보관됐는지 다시 재생해 확인하는 주소입니다.
  previewUrl: (uploadId, exerciseId) =>
    "/api/uploads/" + encodeURIComponent(exerciseId) +
    "/" + encodeURIComponent(uploadId) + "/video",
};
