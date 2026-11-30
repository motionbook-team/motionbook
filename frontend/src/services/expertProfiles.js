import { apiRequest } from "./apiClient.js";

export const expertProfileApi = {
  list: ({ query = "", page = 0, size = 20, sort = "name" } = {}, signal) =>
    apiRequest(
      "/experts?" + new URLSearchParams({ q: query, page, size, sort }),
      {
        signal,
      },
    ),
  detail: (id, signal) =>
    apiRequest("/experts/" + encodeURIComponent(id), { signal }),
  own: (signal) => apiRequest("/experts/me/profile", { signal }),
  save: (body) => apiRequest("/experts/me/profile", { method: "PUT", body }),
};
