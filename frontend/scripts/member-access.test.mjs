import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";
import {
  memberLinks,
  memberReturnPath,
} from "../src/pages/memberNavigation.js";

test("login return path accepts only A private routes", () => {
  for (const path of [
    "/account",
    "/expert/account",
    "/admin/account",
    "/admin/members",
    "/admin/members/00000000-0000-4000-8000-000000000001",
  ])
    assert.equal(memberReturnPath(path), path);
  for (const path of [
    undefined,
    "https://example.com",
    "//example.com",
    "/\\example.com",
    "/admin",
    "/account?next=https://example.com",
    {},
    "javascript:alert(1)",
  ])
    assert.equal(memberReturnPath(path), "/account");
});

test("account links expose only the current role's A workspace", () => {
  assert.ok(
    !memberLinks("USER").some(
      ({ to }) => to.startsWith("/admin") || to.startsWith("/expert"),
    ),
  );
  assert.ok(memberLinks("EXPERT").some(({ to }) => to === "/expert/account"));
  assert.ok(!memberLinks("EXPERT").some(({ to }) => to.startsWith("/admin")));
  assert.ok(memberLinks("ADMIN").some(({ to }) => to === "/admin/members"));
});

const vite = await createServer({
  server: { middlewareMode: true },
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
} finally {
  await vite.close();
}
