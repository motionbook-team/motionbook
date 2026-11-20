import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesLibrarySearch } from "../src/pages/librarySearch.js";
import { cardTilt } from "../src/components/videos/cardTilt.js";

test("search dropdown switches between title and expert name without mixing fields", () => {
  const sample = { title: "스쿼트 교본", expertName: "김민서" };
  assert.equal(matchesLibrarySearch(sample, "쿼트", "title"), true);
  assert.equal(matchesLibrarySearch(sample, "민서", "title"), false);
  assert.equal(matchesLibrarySearch(sample, "민서", "expert"), true);
  assert.equal(matchesLibrarySearch(sample, "스쿼트", "expert"), false);
  assert.equal(matchesLibrarySearch(sample, "  김민  ", "expert"), true);
  assert.equal(matchesLibrarySearch({title:"스쿼트"}, "민서", "expert"), false);
  assert.equal(matchesLibrarySearch(sample, "", "expert"), true);
});

test("tilt remains anchored at center and leans toward the hovered side", () => {
  assert.equal(Math.abs(cardTilt(50, 50, 100, 100).x) + Math.abs(cardTilt(50, 50, 100, 100).y), 0);
  assert.equal(cardTilt(100, 50, 100, 100).y, 3);
  assert.equal(cardTilt(0, 50, 100, 100).y, -3);
  assert.equal(cardTilt(50, 100, 100, 100).x, -3);
  assert.equal(cardTilt(50, 0, 100, 100).x, 3);
  assert.deepEqual(cardTilt(50, 50, 0, 100), {x: 0, y: 0});
});
