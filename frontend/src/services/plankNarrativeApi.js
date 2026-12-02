import { apiRequest } from "./apiClient.js";

// The authenticated session identifies the owner; memberId is never sent as authority.
// Fixtures remain in preview/test entries, never in this production transport.
export const plankNarrativeSource = {
  read({ analysisId, view, signal }) {
    if (!analysisId || !["summary", "detail"].includes(view)) {
      throw new Error("수행 설명 조회 정보를 확인해 주세요.");
    }
    return apiRequest(
      `/analyses/${encodeURIComponent(analysisId)}/plank-narrative?${new URLSearchParams({ view })}`,
      { signal },
    );
  },
};
