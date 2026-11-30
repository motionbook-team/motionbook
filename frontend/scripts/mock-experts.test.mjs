import test from "node:test";
import assert from "node:assert/strict";
import mockExperts, { searchMockExperts } from "../src/data/mockExperts.js";

test("six demo experts have unique ids and local portrait assets", () => {
  assert.equal(mockExperts.length, 6);
  assert.equal(new Set(mockExperts.map((expert) => expert.expertId)).size, 6);
  assert.ok(mockExperts.every((expert) => expert.isMock));
  assert.ok(
    mockExperts.every((expert) =>
      /^\/mock-expert-[1-6]\.jpg$/.test(expert.profileImageUrl),
    ),
  );
});

test("demo expert search matches names and specialties", () => {
  assert.deepEqual(
    searchMockExperts("김도윤").map((expert) => expert.expertId),
    ["mock-expert-01"],
  );
  assert.deepEqual(
    searchMockExperts("필라테스").map((expert) => expert.expertId),
    ["mock-expert-02"],
  );
  assert.deepEqual(
    searchMockExperts("모빌리티").map((expert) => expert.expertId),
    ["mock-expert-04"],
  );
  assert.equal(searchMockExperts("없는 분야").length, 0);
  assert.equal(searchMockExperts("  ").length, 6);
});
