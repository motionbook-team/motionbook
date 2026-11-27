import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";
import {
  memberLinks,
  memberReturnPath,
  loginCancelPath,
  memberWorkspaces,
} from "../src/pages/memberNavigation.js";

test("login return path accepts only A private routes", () => {
  for (const path of [
    "/account",
    "/account/sales",
    "/mypage",
    "/expert/manage/profile",
    "/expert/account",
    "/expert/manage",
    "/admin/account",
    "/admin",
    "/admin/members",
    "/admin/expert-applications",
    "/admin/expert-applications/00000000-0000-4000-8000-000000000001",
    "/admin/members/00000000-0000-4000-8000-000000000001",
  ])
    assert.equal(memberReturnPath(path), path);
  for (const path of [
    undefined,
    "https://example.com",
    "//example.com",
    "/\\example.com",
    "/account?next=https://example.com",
    {},
    "javascript:alert(1)",
  ])
    assert.equal(memberReturnPath(path), "/account");
});

test("login returns to the original workout or product with only supported route parameters", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const job = "00000000-0000-4000-8000-000000000002";
  for (const path of [
    "/compare",
    `/compare?referenceId=${id}&mode=PRECISION`,
    `/compare?referenceId=${id}&mode=COMMON_COMPARISON&analysisId=${job}`,
    `/videos/${id}`,
    `/packages/${id}`,
    `/checkout/${id}`,
    "/history?tab=learning",
  ]) {
    assert.equal(memberReturnPath(path), path);
    assert.equal(loginCancelPath(path), path);
  }
  const report = `/report?analysisId=${job}`;
  assert.equal(memberReturnPath(report), report);
  assert.equal(loginCancelPath(report), "/");
  assert.equal(
    memberReturnPath("/expert/manage?tab=videos"),
    "/expert/manage?tab=videos",
  );
  for (const invalid of [
    "https://example.invalid",
    "//example.invalid",
    "/%2Fexample.invalid",
    `/videos/${id}#fragment`,
    `/checkout/${id}?next=https://example.invalid`,
    `/compare?referenceId=${id}&next=https://example.invalid`,
    `/compare?referenceId=${id}&referenceId=${job}`,
    `/compare?referenceId=${id}&mode=unexpected`,
    `/compare?referenceId=${id}%0A`,
    `/report?analysisId=${job}&extra=1`,
    "/history?tab=learning&demo=records",
    "/history?tab=learning&tab=analysis",
    "/expert/manage?tab=unexpected",
  ]) {
    assert.equal(memberReturnPath(invalid), "/account");
    assert.equal(loginCancelPath(invalid), "/");
  }
});

test("account links expose only the current role's A workspace", () => {
  assert.ok(
    !memberLinks("USER").some(
      ({ to }) => to.startsWith("/admin") || to.startsWith("/expert"),
    ),
  );
  assert.ok(
    memberLinks("EXPERT", true).some(({ to }) => to === "/expert/account"),
  );
  assert.ok(!memberLinks("EXPERT").some(({ to }) => to.startsWith("/admin")));
  assert.ok(memberLinks("ADMIN").some(({ to }) => to === "/admin/members"));
});

test("approved users keep member links and gain expert links without admin access", () => {
  const paths = memberLinks("USER", true).map(({ to }) => to);
  for (const path of [
    "/library",
    "/history",
    "/expert/account",
    "/expert/manage",
  ]) {
    assert.ok(paths.includes(path));
  }
  assert.ok(!paths.some((path) => path.startsWith("/admin")));
});

test("active administrators retain both expert and administrator links", () => {
  const paths = memberLinks("ADMIN", true).map(({ to }) => to);
  assert.ok(paths.includes("/expert/manage"));
  assert.ok(paths.includes("/admin/members"));
  assert.ok(paths.includes("/account/sales"));
});

test("revoked members retain only read-only sales in their expert navigation", () => {
  for (const role of ["USER", "EXPERT", "ADMIN"]) {
    assert.ok(!memberLinks(role).some(({ to }) => to === "/account/sales"));
    const paths = memberLinks(role, false, true).map(({ to }) => to);
    assert.ok(paths.includes("/account/sales"));
    assert.ok(!paths.includes("/expert/manage"));
    assert.ok(!paths.includes("/expert/account"));
    if (role === "ADMIN") assert.ok(paths.includes("/admin/members"));
  }
});

test("workspace navigation keeps the administrator role separate from active expert qualification", () => {
  assert.deepEqual(memberWorkspaces("USER", "ACTIVE"), ["user", "expert"]);
  assert.deepEqual(memberWorkspaces("EXPERT", "REVOKED"), ["user"]);
  assert.deepEqual(memberWorkspaces("EXPERT", "NONE"), ["user"]);
  assert.deepEqual(memberWorkspaces("ADMIN", "NONE"), ["user", "admin"]);
  assert.deepEqual(memberWorkspaces("ADMIN", "ACTIVE"), [
    "user",
    "expert",
    "admin",
  ]);
});

const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
});
try {
  const { default: MemberGate } = await vite.ssrLoadModule(
    "/src/components/members/MemberGate.jsx",
  );
  const { AuthContext } = await vite.ssrLoadModule(
    "/src/context/authContext.js",
  );
  const child = createElement("p", null, "PRIVATE MEMBER CONTENT");
  function render(value, role) {
    return renderToString(
      createElement(
        MemoryRouter,
        { initialEntries: ["/admin/members"] },
        createElement(
          AuthContext.Provider,
          { value: { loading: false, error: "", refresh() {}, ...value } },
          createElement(MemberGate, { role }, child),
        ),
      ),
    );
  }
  test("private content stays hidden while checking or when authentication fails", () => {
    assert.ok(
      !render({ loading: true }, "ADMIN").includes("PRIVATE MEMBER CONTENT"),
    );
    assert.ok(
      !render({ member: null }, "ADMIN").includes("PRIVATE MEMBER CONTENT"),
    );
    assert.ok(
      render({ member: null, error: "Network failure" }, "ADMIN").includes(
        "다시 시도",
      ),
    );
  });
  test("role gate rejects USER/EXPERT and allows ADMIN member reads", () => {
    for (const role of ["USER", "EXPERT"]) {
      const html = render({ member: { memberId: role, role } }, "ADMIN");
      assert.ok(html.includes("접근 권한이 없습니다."));
      assert.ok(!html.includes("PRIVATE MEMBER CONTENT"));
    }
    assert.ok(
      render(
        { member: { memberId: "admin", role: "ADMIN" } },
        "ADMIN",
      ).includes("PRIVATE MEMBER CONTENT"),
    );
  });

  test("an expert role alone cannot render content before the server check", () => {
    const html = render(
      { member: { memberId: "expert", role: "EXPERT" } },
      "EXPERT",
    );
    assert.ok(html.includes("회원 정보를 확인하고 있습니다."));
    assert.ok(!html.includes("PRIVATE MEMBER CONTENT"));
  });
} finally {
  await vite.close();
}
