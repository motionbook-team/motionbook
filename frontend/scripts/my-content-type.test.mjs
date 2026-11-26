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
  const { referenceApi } = await vite.ssrLoadModule(
    "/src/services/references.js",
  );
  const { default: VideoManagePanel } = await vite.ssrLoadModule(
    "/src/components/videos/VideoManagePanel.jsx",
  );
  const { AuthContext } = await vite.ssrLoadModule(
    "/src/context/authContext.js",
  );
  const originalFetch = globalThis.fetch;

  test("owned videos remain available if optional exercise classifications fail", async () => {
    globalThis.fetch = async (url) => {
      if (url.includes("/reference-classification-status"))
        return new Response(
          JSON.stringify({ message: "Classification data missing" }),
          { status: 500 },
        );
      if (url.includes("/experts/me/references"))
        return Response.json([
          { referenceId: "one", title: "Standalone", accessMode: "INDIVIDUAL" },
        ]);
      throw new Error("Unexpected request " + url);
    };
    try {
      const list = await referenceApi.mine(
        "00000000-0000-4000-8000-000000000001",
      );
      assert.equal(list.length, 1);
      assert.equal(list[0].title, "Standalone");
      assert.equal(list[0].classificationStatus, "PENDING");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
  test("classification status uses the authenticated session instead of a supplied expert id", async () => {
    const requested = [];
    globalThis.fetch = async (url) => {
      requested.push(url);
      if (url.includes("/reference-classification-status"))
        return Response.json([
          {
            referenceId: "one",
            classificationStatus: "CLASSIFIED",
            rawExerciseName: "Push up",
            displayName: "Push-up",
            aiStatus: "COMPLETED",
          },
        ]);
      if (url.includes("/experts/me/references"))
        return Response.json([{ referenceId: "one", title: "My video" }]);
      throw new Error("Unexpected request " + url);
    };
    try {
      const list = await referenceApi.mine(
        "00000000-0000-4000-8000-000000000001",
      );
      assert.equal(list[0].classificationStatus, "CLASSIFIED");
      assert.equal(list[0].classifiedExerciseName, "Push-up");
      assert.equal(
        requested.find((url) =>
          url.includes("/reference-classification-status"),
        ),
        "/api/experts/me/reference-classification-status",
      );
      assert.match(
        requested.find((url) => url.includes("/experts/me/references")),
        /expertId=00000000-0000-4000-8000-000000000001/,
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
  test("a failed owned-video request still reports a real error", async () => {
    globalThis.fetch = async (url) =>
      url.includes("/reference-classification-status")
        ? Response.json([])
        : new Response(JSON.stringify({ message: "Unauthorized" }), {
            status: 401,
          });
    try {
      await assert.rejects(
        referenceApi.mine("00000000-0000-4000-8000-000000000001"),
        /Unauthorized/,
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
  test("owned content list exposes three independent content-type choices", () => {
    const member = {
      memberId: "00000000-0000-4000-8000-000000000001",
      role: "EXPERT",
    };
    const html = renderToString(
      createElement(
        AuthContext.Provider,
        { value: { member } },
        createElement(VideoManagePanel, { activeView: "library" }),
      ),
    );
    assert.match(html, /aria-label="콘텐츠 유형"/);
    assert.match(html, />전체<\/button>/);
    assert.match(html, />패키지<\/button>/);
    assert.match(html, />단일 영상<\/button>/);
    assert.match(html, /aria-pressed="true"/);
  });
} finally {
  await vite.close();
}
