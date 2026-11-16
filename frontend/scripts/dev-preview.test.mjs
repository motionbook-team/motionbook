import test from "node:test";
import assert from "node:assert/strict";
import { isLocalPreviewHost } from "../src/components/layout/devPreviewHost.js";

test("local preview is limited to loopback hostnames", () => {
  assert.equal(isLocalPreviewHost("127.0.0.1"), true);
  assert.equal(isLocalPreviewHost("localhost"), true);
  assert.equal(isLocalPreviewHost("example.com"), false);
  assert.equal(isLocalPreviewHost("127.0.0.1.example.com"), false);
  assert.equal(isLocalPreviewHost("192.168.0.10"), false);
  assert.equal(isLocalPreviewHost(""), false);
});
