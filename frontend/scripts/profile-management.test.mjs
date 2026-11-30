import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
});
after(() => vite.close());
const { profileApi, nicknameError, imageError, passwordError, profileError } =
  await vite.ssrLoadModule("/src/services/profile.js");
const { default: ProfileManagement } = await vite.ssrLoadModule(
  "/src/components/profile/ProfileManagement.jsx",
);
const { AuthContext } = await vite.ssrLoadModule("/src/context/authContext.js");
test("nickname validates normalized code points without forcing unique names", () => {
  assert.equal(nicknameError("  운동하는 사람  "), "");
  assert.equal(nicknameError("e\u0301운동"), "");
  for (const value of ["", "가", "가".repeat(31), "가\u200b나"])
    assert.ok(nicknameError(value));
});
test("image guard rejects empty, oversized and unsupported files", () => {
  assert.equal(imageError({ type: "image/png", size: 42 }), "");
  for (const f of [
    null,
    { type: "image/png", size: 0 },
    { type: "image/png", size: 2097153 },
    { type: "image/gif", size: 42 },
  ])
    assert.ok(imageError(f));
});
test("password validation preserves whitespace and matches server UTF16 length", () => {
  assert.equal(passwordError("current1", " newpass ", " newpass "), "");
  assert.ok(passwordError("current1", "newpass1", "different"));
  assert.ok(passwordError("current1", "short", "short"));
  assert.ok(passwordError("", "longpass1", "longpass1"));
});
test("profile APIs reuse session clients, methods, and FormData without explicit content type", async () => {
  const original = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return new Response(
      options.method === "POST"
        ? null
        : JSON.stringify({
            memberId: "id",
            email: "test@example.invalid",
            role: "USER",
          }),
      {
        status: options.method === "POST" ? 204 : 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  };
  try {
    await profileApi.nickname("운동회원");
    await profileApi.image(
      new File(["image"], "test.png", { type: "image/png" }),
    );
    await profileApi.deleteImage();
    await profileApi.password("temporary1", "temporary2");
    assert.deepEqual(
      requests.map((r) => r.options.method),
      ["PATCH", "PUT", "DELETE", "POST"],
    );
    assert.ok(
      requests.every(
        (r) =>
          r.options.credentials === "same-origin" &&
          r.options.headers["X-MotionBook-Auth"] === "1",
      ),
    );
    assert.ok(requests[1].options.body instanceof FormData);
    assert.equal(requests[1].options.headers["Content-Type"], undefined);
    assert.equal(requests[1].options.body.get("image").name, "test.png");
    assert.ok(requests.every((r) => !r.url.includes("memberId")));
  } finally {
    globalThis.fetch = original;
  }
});
test("error handling distinguishes expiration, rate limit and conflict", () => {
  assert.match(profileError({ status: 401 }), /다시 로그인/);
  assert.match(profileError({ status: 429 }), /5분/);
  assert.match(profileError({ status: 409 }), /다른 비밀번호/);
  assert.equal(
    profileError({
      status: 403,
      message: "현재 비밀번호가 올바르지 않습니다.",
    }),
    "현재 비밀번호가 올바르지 않습니다.",
  );
});
test("profile forms expose current values and accessible controls without exposing passwords", () => {
  const member = {
    memberId: "id",
    email: "profile@example.invalid",
    role: "USER",
    nickname: "운동회원",
    profileImageUrl: "/api/auth/me/profile-image?v=1",
  };
  const html = renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(
        AuthContext.Provider,
        { value: { refresh: async () => member, expire() {} } },
        createElement(ProfileManagement, { member, memberType: "일반회원" }),
      ),
    ),
  );
  for (const label of [
    "프로필 사진 편집",
    "닉네임 수정",
    "비밀번호 변경",
    "로그아웃",
  ])
    assert.ok(html.includes(label));
  assert.ok(html.includes("<strong>운동회원</strong>"));
  assert.equal((html.match(/type="password"/g) ?? []).length, 0);
  assert.ok(html.includes(member.profileImageUrl));
  assert.ok(html.includes("<dialog"));
  assert.ok(html.includes('aria-labelledby="profile-photo-title"'));
  assert.ok(html.includes("프로필 사진 미리보기"));
});
