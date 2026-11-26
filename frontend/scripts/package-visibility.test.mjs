import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
});

try {
  const { packageVisibilityAction } = await vite.ssrLoadModule(
    "/src/services/commerce.js",
  );

  test("published packages can be switched to private", () => {
    assert.deepEqual(packageVisibilityAction("PUBLISHED", true), {
      action: "archive",
      label: "비공개로 전환",
      disabled: false,
    });
  });

  test("archived packages can be republished", () => {
    assert.deepEqual(packageVisibilityAction("ARCHIVED", true), {
      action: "publish",
      label: "공개로 전환",
      disabled: false,
    });
  });

  test("unfinished videos prevent publishing even when reopening", () => {
    assert.equal(packageVisibilityAction("ARCHIVED", false).disabled, true);
    assert.equal(packageVisibilityAction("DRAFT", false).disabled, true);
  });

  test("new packages show the initial publish action", () => {
    assert.deepEqual(packageVisibilityAction("DRAFT", true), {
      action: "publish",
      label: "공개하기",
      disabled: false,
    });
    assert.equal(packageVisibilityAction("UNSUPPORTED", true), null);
  });
} finally {
  await vite.close();
}
