import { purchaseApi } from "./purchases.js";
import { commerceApi } from "./commerce.js";
import { diaryRecords, hasDiaryScore } from "./motionDiary.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Same two read APIs and purchaseId merge as HistoryPage's purchased contents.
export async function fetchActivityPurchases({ signal } = {}) {
  const [history, contents] = await Promise.all([
    purchaseApi.history({ signal }),
    commerceApi.purchases(),
  ]);
  if (
    !Array.isArray(history) ||
    !Array.isArray(contents) ||
    !history.every(
      (item) =>
        item &&
        uuid.test(item.purchaseId) &&
        uuid.test(item.productId) &&
        ["COMPLETED", "REFUNDED"].includes(item.status) &&
        typeof item.purchasedAt === "string" &&
        Number.isFinite(Date.parse(item.purchasedAt)),
    ) ||
    !contents.every(
      (item) =>
        item &&
        uuid.test(item.purchaseId) &&
        uuid.test(item.productId) &&
        ["PACKAGE", "VIDEO"].includes(item.productType) &&
        Array.isArray(item.referenceIds) &&
        item.referenceIds.every((id) => uuid.test(id)),
    )
  ) {
    throw new Error("구매 내역 응답을 확인할 수 없습니다.");
  }
  const byId = new Map(contents.map((item) => [item.purchaseId, item]));
  return history.map((purchase) => {
    const content = byId.get(purchase.purchaseId);
    if (content && content.productId !== purchase.productId)
      throw new Error("구매 연결 정보를 확인할 수 없습니다.");
    return { ...content, ...purchase };
  });
}

export function analysisActivity(data) {
  const records = diaryRecords(data.items);
  return {
    records: records.slice(0, 3),
    scored: records.find(hasDiaryScore) ?? null,
    completed: records.filter((item) => item.status === "COMPLETED").length,
    pending: records.filter((item) =>
      ["QUEUED", "EXTRACTING", "COMPARING"].includes(item.status),
    ).length,
    failed: records.filter((item) => item.status === "FAILED").length,
    notComparable: records.filter((item) => item.status === "NOT_COMPARABLE")
      .length,
    total: data.page === 0 && !data.hasMore ? records.length : null,
  };
}

export function purchaseActivity(items) {
  const active = items.filter((item) => item.status === "COMPLETED");
  return {
    count: new Set(active.map((item) => item.productId)).size,
    recent: active
      .slice()
      .sort(
        (left, right) =>
          Date.parse(right.purchasedAt) - Date.parse(left.purchasedAt) ||
          right.purchaseId.localeCompare(left.purchaseId),
      )
      .slice(0, 3),
  };
}

export function activityPurchaseLink(item) {
  if (item.productType === "PACKAGE")
    return "/packages/" + encodeURIComponent(item.productId);
  if (item.productType === "VIDEO" && item.referenceIds?.length === 1)
    return "/videos/" + encodeURIComponent(item.referenceIds[0]);
  return "/history?tab=learning";
}
