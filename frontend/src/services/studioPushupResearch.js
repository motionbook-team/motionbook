import { apiRequest } from "./apiClient.js";

export const studioPushupResearchApi = {
  status: ({ signal } = {}) =>
    apiRequest("/studio/pushup-research/status", { signal }),
  analyze: ({ video, signal }) => {
    const form = new FormData();
    form.append("video", video);
    return apiRequest("/studio/pushup-research/analyze", {
      method: "POST",
      body: form,
      signal,
    });
  },
};
