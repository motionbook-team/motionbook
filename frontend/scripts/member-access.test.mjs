import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";
import {
  memberLinks,
  memberReturnPath,
  getAnalysisVideoReturnPath,
  loginCancelPath,
  memberWorkspaces,
} from "../src/pages/memberNavigation.js";

test("login return path accepts only A private routes", () => {
  for (const path of [
    "/account/sales",
    "/mypage",
    "/expert/manage/profile",
    "/expert/manage",
    "/admin",
    "/admin/members",
    "/admin/videos",
    "/admin/expert-applications",
    "/admin/expert-applications/00000000-0000-4000-8000-000000000001",
    "/admin/members/00000000-0000-4000-8000-000000000001",
  ])
    assert.equal(memberReturnPath(path), path);
  for (const path of [
    undefined,
    "/account",
    "/expert/account",
    "/admin/account",
    "https://example.com",
    "//example.com",
    "/\\example.com",
    "/account?next=https://example.com",
    {},
    "javascript:alert(1)",
  ])
    assert.equal(memberReturnPath(path), "/mypage");
});

test("analysis breadcrumb returns to the exact page that launched the comparison", () => {
  const referenceId = "00000000-0000-4000-8000-000000000001";
  const packageId = "00000000-0000-4000-8000-000000000002";
  const standalonePath = "/videos/" + referenceId;
  const packagePath = "/packages/" + packageId + "?videoId=" + referenceId;

  assert.equal(
    getAnalysisVideoReturnPath(referenceId, standalonePath),
    standalonePath,
  );
  assert.equal(
    getAnalysisVideoReturnPath(referenceId, packagePath),
    packagePath,
  );
  assert.equal(
    getAnalysisVideoReturnPath(referenceId, "/packages/" + packageId),
    standalonePath,
  );
  assert.equal(
    getAnalysisVideoReturnPath(
      referenceId,
      "/packages/" +
        packageId +
        "?videoId=00000000-0000-4000-8000-000000000003",
    ),
    standalonePath,
  );
  assert.equal(
    getAnalysisVideoReturnPath(referenceId, "https://example.invalid"),
    standalonePath,
  );

  const params = new URLSearchParams({
    referenceId,
    mode: "COMMON_COMPARISON",
    returnTo: packagePath,
  });
  const loginReturn = "/compare?" + params.toString();
  assert.equal(memberReturnPath(loginReturn), loginReturn);
  assert.equal(loginCancelPath(loginReturn), loginReturn);
  assert.equal(
    memberReturnPath(
      "/compare?" +
        new URLSearchParams({
          referenceId,
          mode: "COMMON_COMPARISON",
          returnTo: "https://example.invalid",
        }),
    ),
    "/mypage",
  );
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
    assert.equal(memberReturnPath(invalid), "/mypage");
    assert.equal(loginCancelPath(invalid), "/");
  }
});

test("account settings are shared while workspace links stay role-specific", () => {
  const userPaths = memberLinks("USER").map(({ to }) => to);
  assert.ok(userPaths.includes("/library"));
  assert.ok(userPaths.includes("/history"));
  assert.ok(!userPaths.some((path) => path.startsWith("/admin")));
  assert.ok(!userPaths.some((path) => path.startsWith("/expert")));

  const expertPaths = memberLinks("USER", true).map(({ to }) => to);
  assert.ok(expertPaths.includes("/expert/manage"));
  assert.ok(expertPaths.includes("/experts"));
  assert.ok(!expertPaths.includes("/expert/account"));

  const adminPaths = memberLinks("ADMIN", true).map(({ to }) => to);
  assert.ok(adminPaths.includes("/admin/members"));
  assert.ok(adminPaths.includes("/admin/expert-applications"));
  assert.ok(adminPaths.includes("/admin/videos"));
  assert.ok(!adminPaths.includes("/admin"));
  assert.ok(!adminPaths.includes("/admin/account"));
});

test("approved users keep member links and gain expert tools without admin access", () => {
  const paths = memberLinks("USER", true).map(({ to }) => to);
  for (const path of ["/library", "/history", "/experts", "/expert/manage"]) {
    assert.ok(paths.includes(path));
  }
  assert.ok(!paths.includes("/expert/account"));
  assert.ok(!paths.some((path) => path.startsWith("/admin")));
});

test("active administrators retain expert tools and administrator tools without a duplicate account page", () => {
  const paths = memberLinks("ADMIN", true).map(({ to }) => to);
  assert.ok(paths.includes("/expert/manage"));
  assert.ok(paths.includes("/admin/members"));
  assert.ok(paths.includes("/account/sales"));
  assert.ok(!paths.includes("/admin/account"));
});

test("revoked members retain only read-only sales in their expert navigation", () => {
  for (const role of ["USER", "EXPERT", "ADMIN"]) {
    assert.ok(!memberLinks(role).some(({ to }) => to === "/account/sales"));
    const paths = memberLinks(role, false, true).map(({ to }) => to);
    assert.ok(paths.includes("/account/sales"));
    assert.ok(!paths.includes("/expert/manage"));
    assert.ok(!paths.includes("/expert/account"));
    if (role === "ADMIN") {
      assert.ok(paths.includes("/admin/members"));
      assert.ok(paths.includes("/admin/videos"));
      assert.ok(!paths.includes("/admin"));
      assert.ok(!paths.includes("/admin/account"));
    }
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
