import { apiRequest } from "./apiClient.js";

export const commerceApi = {
  packages: (expertId) =>
    apiRequest(
      "/packages" +
        (expertId ? "?expertId=" + encodeURIComponent(expertId) : ""),
    ),
  package: (id) => apiRequest("/packages/" + encodeURIComponent(id)),
  mine: () => apiRequest("/experts/me/packages"),
  myVideos: () => apiRequest("/experts/me/video-status"),
  sales: () => apiRequest("/experts/me/sales"),
  create: (data) =>
    apiRequest("/experts/me/packages", { method: "POST", body: data }),
  update: (id, data) =>
    apiRequest("/experts/me/packages/" + encodeURIComponent(id), {
      method: "PUT",
      body: data,
    }),
  updatePrice: (id, priceKrw) =>
    apiRequest("/experts/me/packages/" + encodeURIComponent(id) + "/price", {
      method: "PATCH",
      body: { priceKrw },
    }),
  publish: (id) =>
    apiRequest("/experts/me/packages/" + encodeURIComponent(id) + "/publish", {
      method: "POST",
    }),
  archive: (id) =>
    apiRequest("/experts/me/packages/" + encodeURIComponent(id) + "/archive", {
      method: "POST",
    }),
  publishVideo: (id) =>
    apiRequest(
      "/experts/me/references/" + encodeURIComponent(id) + "/publish",
      { method: "POST" },
    ),
  accessVideo: (id) =>
    apiRequest("/references/" + encodeURIComponent(id) + "/access"),
  catalogAccess: () => apiRequest("/references/catalog-access"),
  demoPurchase: (productType, productId) =>
    apiRequest("/purchases/demo", {
      method: "POST",
      body: { productType, productId },
    }),
  purchases: () => apiRequest("/purchases/me"),
};
