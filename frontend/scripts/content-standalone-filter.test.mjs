import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { isStandaloneContentVideo, getContentCounts } from "../src/services/contentCounts.js";

test("package member is omitted from standalone list unless independently offered", () => {
  const packageIds = new Set(["in-package", "both"]);
  assert.equal(isStandaloneContentVideo({ referenceId: "in-package", accessMode: "INDIVIDUAL", publicationStatus: "PUBLISHED" }, packageIds), false);
  assert.equal(isStandaloneContentVideo({ referenceId: "in-package", accessMode: "PACKAGE_ONLY" }, packageIds), false);
  assert.equal(isStandaloneContentVideo({ referenceId: "both", accessMode: "BOTH" }, packageIds), true);
  assert.equal(isStandaloneContentVideo({ referenceId: "separate", accessMode: "INDIVIDUAL" }, packageIds), true);
  assert.equal(isStandaloneContentVideo({ referenceId: "unlinked-only", accessMode: "PACKAGE_ONLY" }, packageIds), false);
});
test("visible list and registered headline share the exact same exclusion logic", () => {
  const source = readFileSync(new URL("../src/components/videos/VideoManagePanel.jsx", import.meta.url), "utf8");
  assert.match(source, /!isStandaloneContentVideo\(video, packageIds\)/);
  const packages = [{ videos: [{ referenceId: "in-package" }] }];
  const videos = [
    { referenceId: "in-package", accessMode: "INDIVIDUAL" },
    { referenceId: "separate", accessMode: "INDIVIDUAL" },
  ];
  assert.equal(getContentCounts(videos, packages).contentCount, 2);
  assert.equal(videos.filter((item) => isStandaloneContentVideo(item, new Set(["in-package"]))).length, 1);
});
