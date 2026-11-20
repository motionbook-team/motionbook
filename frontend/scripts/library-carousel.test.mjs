import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseLibrarySections } from "../src/pages/librarySections.js";
import { edgeScrollVelocity } from "../src/components/videos/carouselMotion.js";

test("default library caps each category at ten, retaining newest API order", () => {
  const packages = Array.from({length: 12}, (_, i) => ({packageId: "package-" + i}));
  const videos = Array.from({length: 14}, (_, i) => ({referenceId: "video-" + i}));
  const result = chooseLibrarySections([...packages, ...videos]);
  assert.equal(result.visiblePackages.length, 10);
  assert.equal(result.visibleVideos.length, 10);
  assert.equal(result.visiblePackages[0], packages[0]);
  assert.equal(result.visibleVideos.at(-1), videos[9]);
  assert.equal(chooseLibrarySections([...packages, ...videos], "packages").visiblePackages.length, 12);
  assert.equal(chooseLibrarySections([...packages, ...videos], "videos").visibleVideos.length, 14);
});

test("edge hover scroll is stationary at the center and accelerates toward edges", () => {
  assert.equal(edgeScrollVelocity(500, 1000), 0);
  assert.equal(edgeScrollVelocity(0, 1000), -850);
  assert.ok(Math.abs(edgeScrollVelocity(1000, 1000) - 850) < 0.00001);
  assert.ok(edgeScrollVelocity(50, 1000) < edgeScrollVelocity(200, 1000));
  assert.ok(edgeScrollVelocity(950, 1000) > edgeScrollVelocity(800, 1000));
  assert.equal(edgeScrollVelocity(20, 0), 0);
});
