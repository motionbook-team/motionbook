import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
});

try {
  const { myPageExpertMenu } = await vite.ssrLoadModule(
    "/src/pages/myPageExpertMenu.js",
  );

  test("a rejected applicant can request a new review while retaining the old result", () => {
    const menu = myPageExpertMenu({
      qualificationStatus: "NONE",
      latestApplication: { status: "REJECTED" },
    });
    assert.equal(menu.canApply, true);
    assert.equal(menu.status, "??? ?? ??");
    assert.match(menu.description, /?? ?? ??? ??/);
  });

  test("a revoked qualification cannot be restored through application resubmission", () => {
    const menu = myPageExpertMenu({
      qualificationStatus: "REVOKED",
      latestApplication: { status: "REJECTED" },
    });
    assert.equal(menu.canApply, undefined);
    assert.equal(menu.status, "??? ?? ??");
  });
} finally {
  await vite.close();
}
