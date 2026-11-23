import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import {
  getContentCounts,
  isStandaloneContentVideo,
} from "../src/services/contentCounts.js";

test("registered content counts packages and separately available videos", () => {
  const videos = [
    { referenceId: "a", accessMode: "PACKAGE_ONLY", processingStatus: "READY" },
    { referenceId: "b", accessMode: "INDIVIDUAL", processingStatus: "READY" },
    { referenceId: "c", accessMode: "BOTH", processingStatus: "PROCESSING" },
  ];
  const packages = [{ videos: [{ referenceId: "a" }, { referenceId: "c" }] }];
  const counts = getContentCounts(videos, packages);
  assert.equal(counts.contentCount, 3);
  assert.equal(counts.totalVideos, 3);
  assert.equal(counts.standaloneCount, 2);
});

test("current list count follows filtered package and video rows", () => {
  const source = readFileSync(
    new URL("../src/components/videos/VideoManagePanel.jsx", import.meta.url),
    "utf8",
  );
  assert.match(
    source,
    /const visibleCount = visiblePackages\.length \+ visibleVideos\.length/,
  );
  assert.match(
    source,
    /현재 목록\s*(?:\{\s*" "\s*\}\s*)?<strong>\s*\{loading \|\| packagesLoading \? "–" : visibleCount\}\s*<\/strong>\s*개/,
  );
});
