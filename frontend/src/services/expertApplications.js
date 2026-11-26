import { memberRequest } from "./memberClient.js";

const ownPath = "/expert-applications";
const adminPath = "/admin/expert-applications";
const applicationPath = (id) => adminPath + "/" + encodeURIComponent(id);

export const expertApplicationApi = {
  summary: (signal) => memberRequest(ownPath + "/me", { signal }),
  apply: (signal) => memberRequest(ownPath, { method: "POST", signal }),
  pending: (page, signal) =>
    memberRequest(adminPath + "?" + new URLSearchParams({ page, size: 20 }), {
      signal,
    }),
  detail: (id, signal) => memberRequest(applicationPath(id), { signal }),
  approve: (id, signal) =>
    memberRequest(applicationPath(id) + "/approve", { method: "POST", signal }),
  reject: (id, signal) =>
    memberRequest(applicationPath(id) + "/reject", { method: "POST", signal }),
};
