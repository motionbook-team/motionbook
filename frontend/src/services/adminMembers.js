import { memberRequest } from "./memberClient.js";

export const adminMemberApi = {
  list: ({ q = "", role = "", page = 0, size = 20 } = {}, { signal } = {}) =>
    memberRequest(
      "/admin/members?" + new URLSearchParams({ q, role, page, size }),
      { signal },
    ),
  detail: (memberId, { signal } = {}) =>
    memberRequest("/admin/members/" + encodeURIComponent(memberId), { signal }),
  revokeQualification: (memberId, reason, { signal } = {}) =>
    memberRequest(
      "/admin/expert-qualifications/" +
        encodeURIComponent(memberId) +
        "/revoke",
      { method: "POST", body: { reason }, signal },
    ),
};
