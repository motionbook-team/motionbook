import { apiRequest } from "./apiClient.js";
import { kakaoPaymentApi } from "./kakaoPayments.js";

export const purchaseApi = {
  product: (referenceId, { signal } = {}) =>
    apiRequest("/products/by-reference/" + encodeURIComponent(referenceId), {
      signal,
    }),
  buy: (productId) =>
    apiRequest("/purchases", { method: "POST", body: { productId } }),
  history: ({ signal } = {}) => apiRequest("/purchases/me", { signal }),
  refund: async (purchaseId, body) => {
    try {
      return await apiRequest(
        "/purchases/" + encodeURIComponent(purchaseId) + "/refund",
        { method: "POST", body },
      );
    } catch (error) {
      if (error.status === 409) {
        const order = await kakaoPaymentApi
          .forPurchase(purchaseId)
          .catch(() => null);
        if (order) error.paymentOrderId = order.orderId;
      }
      throw error;
    }
  },
};

export const refundReasons = {
  CONTENT_NOT_AS_EXPECTED: "콘텐츠가 기대와 다름",
  WRONG_EXERCISE_VIDEO: "원하는 운동 영상이 아님",
  PLAYBACK_OR_ANALYSIS_ERROR: "영상 재생 또는 분석 오류",
  ACCIDENTAL_PURCHASE: "실수로 구매",
  OTHER: "기타",
};

export function refundRequest(refundReason, detail) {
  if (!Object.hasOwn(refundReasons, refundReason)) {
    throw new Error("환불 사유를 선택해 주세요.");
  }
  const refundDetail = refundReason === "OTHER" ? detail.trim() : null;
  if (
    refundReason === "OTHER" &&
    (!refundDetail || [...refundDetail].length > 500)
  ) {
    throw new Error("상세 사유를 1~500자로 입력해 주세요.");
  }
  return { refundReason, refundDetail };
}
