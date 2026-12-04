import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";
import {
  attachPublicExpertNames,
  mergePublicCatalog,
} from "../src/services/publicCatalog.js";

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

test("public catalog resolves expert names for direct and demo-assigned content", () => {
  const items = attachPublicExpertNames(
    [
      { packageId: "package-1", expertId: "public-expert-1" },
      {
        packageId: "3219cb06-dab9-5a46-b663-181de850ec57",
        expertId: "internal-package-owner",
      },
      {
        referenceId: "a4ebefef-c2e6-4edd-90eb-8ae54cd87257",
        expertId: "internal-video-owner",
      },
    ],
    [
      { expertId: "public-expert-1", displayName: "김민서" },
      {
        expertId: "e107566f-77ce-43c2-8a72-2d807a252441",
        displayName: "박지환",
      },
    ],
  );

  assert.equal(items[0].expertName, "김민서");
  assert.equal(items[1].expertName, "박지환");
  assert.equal(items[2].expertName, "박지환");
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
  const { default: ExpertPhoto } = await vite.ssrLoadModule(
    "/src/components/experts/ExpertPhoto.jsx",
  );
  test("expert photo uses the default avatar when no profile image exists", () => {
    const html = renderToString(
      createElement(ExpertPhoto, { name: "김지환", url: null }),
    );
    assert.match(html, /src="\/default-avatar\.svg"/);
    assert.doesNotMatch(html, /김지환|>김</);
  });
  test("home cards include a package detail link and a standalone video link", () => {
    const items = attachPublicExpertNames(
      mergePublicCatalog(videos, packages)
        .map((item) => ({ ...item, expertId: "expert-1" }))
        .slice(0, 3),
      [{ expertId: "expert-1", displayName: "김민서" }],
    );
    const html = renderToString(
      createElement(
        MemoryRouter,
        null,
        createElement(ReferenceCards, { items, libraryStyle: true }),
      ),
    );
    assert.match(html, /Three lesson package/);
    assert.match(html, /김민서/);
    assert.doesNotMatch(html, /이름 미등록/);
    assert.match(html, /href="\/packages\/package-1"/);
    assert.match(html, /href="\/videos\/video-0"/);
  });
} finally {
  await vite.close();
}
