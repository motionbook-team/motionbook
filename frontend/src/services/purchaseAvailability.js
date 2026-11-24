export const purchaseUnavailableMessage =
  "현재 구매할 수 없는 상품입니다. 최신 상품 상태를 확인해 주세요.";

// A conflict never retries the purchase. Only refresh the display snapshot.
export async function refreshPurchaseConflict(error, reload) {
  if (error?.status !== 409) throw error;
  try {
    return { data: await reload(), message: purchaseUnavailableMessage };
  } catch {
    return {
      data: null,
      message: `${purchaseUnavailableMessage} 상태를 다시 불러오지 못했으니 화면을 새로고침해 주세요.`,
    };
  }
}
