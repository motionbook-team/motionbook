import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";
import { mergePublicCatalog } from "../src/services/publicCatalog.js";

const videos = Array.from({ length: 5 }, (_, index) => ({
  referenceId: `video-${index}`,
  title: `Standalone ${index}`,
  priceKrw: 1000,
  accessMode: "INDIVIDUAL",
}));
const packages = [
  {
    packageId: "package-1",
    title: "Three lesson package",
    priceKrw: 0,
    videos: [
      { referenceId: "lesson-1" },
      { referenceId: "lesson-2" },
      { referenceId: "lesson-3" },
    ],
  },
];

test("public catalog includes packages before videos, even with many standalone videos", () => {
  const items = mergePublicCatalog(videos, packages, [
    { referenceId: "video-0", accessMode: "INDIVIDUAL", accessible: true },
  ]);
  assert.equal(items.length, 6);
  assert.equal(items[0].packageId, "package-1");
  assert.equal(items[0].accessMode, "FREE");
  assert.equal(items[1].accessible, true);
  assert.equal(items[2].accessible, false);
  assert.equal(items.slice(0, 3).filter((item) => item.packageId).length, 1);
});

const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
});
try {
  const { default: ReferenceCards } = await vite.ssrLoadModule(
    "/src/components/videos/ReferenceCards.jsx",
  );
  test("home cards include a package detail link and a standalone video link", () => {
    const items = mergePublicCatalog(videos, packages).slice(0, 3);
    const html = renderToString(
      createElement(
        MemoryRouter,
        null,
        createElement(ReferenceCards, { items, libraryStyle: true }),
      ),
    );
    assert.match(html, /Three lesson package/);
    assert.match(html, /href="\/packages\/package-1"/);
    assert.match(html, /href="\/videos\/video-0"/);
  });
} finally {
  await vite.close();
}
