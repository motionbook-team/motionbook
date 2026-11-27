import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";
import { getContentCounts } from "../src/services/contentCounts.js";

const videos = [
  {
    referenceId: "single",
    accessMode: "INDIVIDUAL",
    processingStatus: "READY",
  },
  {
    referenceId: "first",
    accessMode: "PACKAGE_ONLY",
    processingStatus: "READY",
  },
  {
    referenceId: "second",
    accessMode: "PACKAGE_ONLY",
    processingStatus: "READY",
  },
  {
    referenceId: "third",
    accessMode: "PACKAGE_ONLY",
    processingStatus: "READY",
  },
];
const packages = [
  {
    packageId: "bundle",
    title: "Test bundle",
    description: "Three lessons",
    priceKrw: 0,
    publicationStatus: "PUBLISHED",
    videos: [
      { referenceId: "first", title: "Lesson 1" },
      { referenceId: "second", title: "Lesson 2" },
      { referenceId: "third", title: "Lesson 3" },
    ],
  },
];

test("headline counts one standalone video and one package", () => {
  assert.deepEqual(getContentCounts(videos, packages), {
    contentCount: 2,
    standaloneCount: 1,
    totalVideos: 4,
    pendingCount: 0,
  });
});

test("package-only videos are excluded from separate content counts", () => {
  assert.equal(getContentCounts(videos.slice(1), packages).contentCount, 1);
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
  test("library renders a package card opening its package detail page", () => {
    const html = renderToString(
      createElement(
        MemoryRouter,
        null,
        createElement(ReferenceCards, { items: packages, libraryStyle: true }),
      ),
    );
    assert.match(html, /Test bundle/);
    assert.match(html, /\/packages\/bundle/);
    assert.match(html, /PACKAGE/);
    assert.doesNotMatch(html, /href="\/videos\/first/);
  });
} finally {
  await vite.close();
}
