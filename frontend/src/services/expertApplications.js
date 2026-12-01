import { memberRequest } from "./memberClient.js";

const ownPath = "/expert-applications";
const adminPath = "/admin/expert-applications";
const applicationPath = (id) => adminPath + "/" + encodeURIComponent(id);

function list(status, page, signal) {
  const query = new URLSearchParams({ page, size: 20 });
  if (status !== "PENDING") query.set("status", status);
  return memberRequest(adminPath + "?" + query, { signal });
}

export const expertApplicationApi = {
  summary: (signal) => memberRequest(ownPath + "/me", { signal }),
  apply: (signal) => memberRequest(ownPath, { method: "POST", signal }),
  list,
  pending: (page, signal) => list("PENDING", page, signal),
  rejected: (page, signal) => list("REJECTED", page, signal),
  detail: (id, signal) => memberRequest(applicationPath(id), { signal }),
  approve: (id, signal) =>
    memberRequest(applicationPath(id) + "/approve", { method: "POST", signal }),
  reject: (id, signal) =>
    memberRequest(applicationPath(id) + "/reject", { method: "POST", signal }),
  reapply: (id, signal) =>
    memberRequest(applicationPath(id) + "/reapply", { method: "POST", signal }),
};
