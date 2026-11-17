import { test } from "node:test";
import assert from "node:assert/strict";
import { isUsableCommonReference } from "../src/services/analysisReport.js";

const reference = {
  referenceId: "00000000-0000-4000-8000-000000000001",
  processingStatus: "READY",
  hidden: false,
  priceKrw: 0,
};

test("package-only reference is not silently treated as free", () => {
  assert.equal(
    isUsableCommonReference({ ...reference, accessMode: "PACKAGE_ONLY" }),
    false,
  );
});

test("paid references require a granted entitlement", () => {
  const paid = { ...reference, priceKrw: 19900, accessMode: "INDIVIDUAL" };
  assert.equal(isUsableCommonReference(paid), false);
  assert.equal(isUsableCommonReference(paid, false), false);
  assert.equal(isUsableCommonReference(paid, true), true);
});

test("free references remain usable by guests", () => {
  assert.equal(
    isUsableCommonReference({ ...reference, accessMode: "FREE" }),
    true,
  );
});

test("incomplete or hidden videos are not usable even after purchase", () => {
  assert.equal(
    isUsableCommonReference({ ...reference, processingStatus: "FAILED" }, true),
    false,
  );
  assert.equal(
    isUsableCommonReference({ ...reference, hidden: true }, true),
    false,
  );
});
