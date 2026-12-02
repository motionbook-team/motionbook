import assert from "node:assert/strict";
import test from "node:test";
import { myPageExpertMenu } from "../src/pages/myPageExpertMenu.js";

test("a rejected applicant can request a new review while retaining the old result", () => {
  const menu = myPageExpertMenu({
    qualificationStatus: "NONE",
    latestApplication: { status: "REJECTED" },
  });
  assert.equal(menu.canApply, true);
  assert.equal(menu.status, "재심사 신청 가능");
  assert.match(menu.description, /기존 거절 이력은 보존됩니다/);
});

test("a revoked qualification cannot be restored through application resubmission", () => {
  const menu = myPageExpertMenu({
    qualificationStatus: "REVOKED",
    latestApplication: { status: "REJECTED" },
  });
  assert.equal(menu.canApply, undefined);
  assert.equal(menu.status, "전문가 자격 취소");
});
