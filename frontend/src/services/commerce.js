import { apiRequest } from "./apiClient.js";

export function packageVisibilityAction(status, videosReady) {
  if (status === "PUBLISHED") {
    return { action: "archive", label: "비공개로 전환", disabled: false };
  }
  if (status === "DRAFT" || status === "ARCHIVED") {
    return {
      action: "publish",
      label: status === "ARCHIVED" ? "공개로 전환" : "공개하기",
      disabled: !videosReady,
    };
  }
  return null;
}

export const commerceApi = {
  packages: (expertId) =>
    apiRequest(
      "/catalog/packages" +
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
  remove: (id) =>
    apiRequest("/experts/me/packages/" + encodeURIComponent(id), {
      method: "DELETE",
    }),
  archive: (id) =>
    apiRequest("/experts/me/packages/" + encodeURIComponent(id) + "/archive", {
      method: "POST",
    }),
  productSaleStatus: (id) =>
    apiRequest("/experts/me/products/by-reference/" + encodeURIComponent(id)),
  setProductSale: (id, saleActive) =>
    apiRequest("/experts/me/products/by-reference/" + encodeURIComponent(id), {
      method: "PUT",
      body: { saleActive },
    }),
  setVideoPublication: (id, published) =>
    apiRequest(
      "/experts/me/references/" + encodeURIComponent(id) + "/publication",
      {
        method: "PUT",
        body: { published },
      },
    ),
  publishVideo: (id) =>
    apiRequest(
      "/experts/me/references/" + encodeURIComponent(id) + "/publish",
      { method: "POST" },
    ),
  accessVideo: (id) =>
    apiRequest("/references/" + encodeURIComponent(id) + "/access"),
  catalogAccess: () => apiRequest("/references/catalog-access"),
  purchaseVideo: async (referenceId) => {
    const product = await apiRequest(
      "/products/by-reference/" + encodeURIComponent(referenceId),
    );
    return apiRequest("/purchases", {
      method: "POST",
      body: { productId: product.productId },
    });
  },
  purchasePackage: (packageId) =>
    apiRequest("/packages/" + encodeURIComponent(packageId) + "/purchase", {
      method: "POST",
    }),
  purchases: () => apiRequest("/purchases/me/learning"),
};
