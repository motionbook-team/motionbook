import { apiRequest } from "./apiClient.js";

const base = "/payments/kakaopay";
export const kakaoPaymentApi = {
  config: () => apiRequest(base + "/config"),
  ready: (productId, productType) =>
    apiRequest(base + "/orders", {
      method: "POST",
      body: { productId, productType },
    }),
  get: (id) => apiRequest(base + "/orders/" + encodeURIComponent(id)),
  approve: (id, state, pgToken, initialOnly = false) =>
    apiRequest(base + "/orders/" + encodeURIComponent(id) + "/approve", {
      method: "POST",
      body: { state, pgToken, initialOnly },
    }),
  reconcile: (id) =>
    apiRequest(base + "/orders/" + encodeURIComponent(id) + "/reconcile", {
      method: "POST",
    }),
  abandon: (id, state) =>
    apiRequest(base + "/orders/" + encodeURIComponent(id) + "/abandon", {
      method: "POST",
      body: { state },
    }),
  forPurchase: (id) =>
    apiRequest(base + "/purchases/" + encodeURIComponent(id)),
};

export const paymentStatusLabels = {
  CREATED: "결제 준비 중",
  READY: "결제 승인 대기",
  APPROVING: "결제 승인 확인 중",
  APPROVED: "구매 기록 저장 확인 중",
  COMPLETED: "테스트 결제 및 구매 완료",
  CANCELING: "전액 취소 확인 중",
  CANCELED: "전액 취소 완료",
  FAILED: "결제가 완료되지 않았습니다",
  RECOVERY_REQUIRED: "결제 결과 확인이 필요합니다",
};
