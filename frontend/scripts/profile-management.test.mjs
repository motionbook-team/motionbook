import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
const {
  profileApi,
  nicknameError,
  imageError,
  prepareProfileImage,
  passwordError,
  profileError,
} = await vite.ssrLoadModule("/src/services/profile.js");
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
test("image guard accepts common browser image types and permits 20 MB source files", () => {
  for (const type of [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/avif",
    "image/heic",
    "image/svg+xml",
  ])
    assert.equal(imageError({ type, size: 42 }), "");
  for (const file of [
    null,
    { type: "image/png", size: 0 },
    { type: "image/png", size: 20 * 1024 * 1024 + 1 },
    { type: "text/plain", size: 42 },
  ])
    assert.ok(imageError(file));
});

test("profile image preparation center-crops and converts browser images to compact JPEG", async () => {
  const originalBitmap = globalThis.createImageBitmap;
  const originalDocument = globalThis.document;
  let drawArguments;
  const bitmap = {
    width: 400,
    height: 200,
    close() {},
  };
  globalThis.createImageBitmap = async () => bitmap;
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, "canvas");
      return {
        getContext() {
          return {
            fillRect() {},
            drawImage(...args) {
              drawArguments = args;
            },
          };
        },
        toBlob(callback, type, quality) {
          assert.equal(type, "image/jpeg");
          assert.equal(quality, 0.9);
          callback(new Blob(["jpeg"], { type }));
        },
      };
    },
  };
  try {
    const result = await prepareProfileImage(
      new File(["source"], "portrait.webp", { type: "image/webp" }),
    );
    assert.equal(result.type, "image/jpeg");
    assert.equal(result.name, "portrait.jpg");
    assert.deepEqual(drawArguments, [bitmap, 100, 0, 200, 200, 0, 0, 256, 256]);
  } finally {
    if (originalBitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = originalBitmap;
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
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
  assert.ok(html.includes('accept="image/*"'));
  assert.ok(html.includes("원본 20MB 이하"));
});
test("expert profile certificate entries stay local and never enter the profile API request", () => {
  const source = readFileSync(
    new URL(
      "../src/components/experts/ExpertProfileEditor.jsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(
    source,
    /const \[credentials, setCredentials\] = useState\(\[\]\)/,
  );
  assert.match(source, /발표용 목록이며 서버에 저장되지 않습니다/);
  assert.match(source, /placeholder="자격증 이름"/);
  assert.match(source, /delete fields\.credentials/);
  assert.doesNotMatch(source, /issuer|draft\.credentials/);
  const saveStart = source.indexOf("expertProfileApi.save({");
  const saveEnd = source.indexOf("});", saveStart);
  assert.ok(saveStart >= 0 && saveEnd > saveStart);
  assert.doesNotMatch(source.slice(saveStart, saveEnd), /credentials/);
});
