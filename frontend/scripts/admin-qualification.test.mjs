import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
});

try {
  const { AdminQualificationPanel } = await vite.ssrLoadModule(
    "/src/components/members/AdminQualificationPanel.jsx",
  );
  const { AuthContext } = await vite.ssrLoadModule(
    "/src/context/authContext.js",
  );
  const { adminMemberApi } = await vite.ssrLoadModule(
    "/src/services/adminMembers.js",
  );
  const { expertApplicationApi } = await vite.ssrLoadModule(
    "/src/services/expertApplications.js",
  );

  test("qualification controls are shown only for an active qualification", () => {
    const render = (qualificationStatus, role) =>
      renderToString(
        createElement(
          AuthContext.Provider,
          { value: { expire() {}, refresh() {} } },
          createElement(AdminQualificationPanel, {
            member: { memberId: "fixture", role, qualificationStatus },
          }),
        ),
      );
    assert.match(render("ACTIVE", "USER"), /자격 취소 검토/);
    assert.doesNotMatch(render("NONE", "EXPERT"), /자격 취소 검토/);
    assert.doesNotMatch(render("REVOKED", "ADMIN"), /자격 취소 검토/);
    assert.doesNotMatch(render(undefined, "USER"), /자격 취소 검토/);
    assert.match(render("REVOKED", "ADMIN"), /자격 취소됨/);
  });

  test("revocation sends only the target and reason through the existing auth client", async () => {
    const originalFetch = globalThis.fetch;
    const memberId = "00000000-0000-4000-8000-000000000012";
    const controller = new AbortController();
    globalThis.fetch = async (url, request) => {
      assert.equal(
        url,
        "/api/admin/expert-qualifications/" + memberId + "/revoke",
      );
      assert.equal(request.method, "POST");
      assert.equal(request.credentials, "same-origin");
      assert.equal(request.headers["X-MotionBook-Auth"], "1");
      assert.equal(request.headers["Content-Type"], "application/json");
      assert.deepEqual(JSON.parse(request.body), { reason: "검증 사유" });
      assert.equal(request.signal, controller.signal);
      return Response.json({ memberId, status: "REVOKED" });
    };
    try {
      assert.deepEqual(
        await adminMemberApi.revokeQualification(memberId, "검증 사유", {
          signal: controller.signal,
        }),
        { memberId, status: "REVOKED" },
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("review queue, detail, approve and reject use the existing admin contract", async () => {
    const originalFetch = globalThis.fetch;
    const id = "00000000-0000-4000-8000-000000000013";
    const base = "/api/admin/expert-applications";
    const signal = new AbortController().signal;
    const seen = [];
    globalThis.fetch = async (url, request) => {
      seen.push([url, request.method]);
      assert.equal(request.credentials, "same-origin");
      assert.equal(request.headers["X-MotionBook-Auth"], "1");
      assert.equal(request.body, undefined);
      assert.equal(request.signal, signal);
      return Response.json({ applicationId: id });
    };
    try {
      await expertApplicationApi.pending(1, signal);
      await expertApplicationApi.detail(id, signal);
      await expertApplicationApi.approve(id, signal);
      await expertApplicationApi.reject(id, signal);
      await expertApplicationApi.rejected(1, signal);
      await expertApplicationApi.reapply(id, signal);
      assert.deepEqual(seen, [
        [base + "?page=1&size=20", "GET"],
        [base + "/" + id, "GET"],
        [base + "/" + id + "/approve", "POST"],
        [base + "/" + id + "/reject", "POST"],
        [base + "?page=1&size=20&status=REJECTED", "GET"],
        [base + "/" + id + "/reapply", "POST"],
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
} finally {
  await vite.close();
}
