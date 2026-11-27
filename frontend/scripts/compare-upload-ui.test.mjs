import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(
  new URL("../src/pages/ComparePage.jsx", import.meta.url),
  "utf8",
);
const style = readFileSync(
  new URL("../src/pages/ComparePage.module.css", import.meta.url),
  "utf8",
);

test("comparison upload offers drag-drop and an accessible file picker", () => {
  assert.match(component, /onDrop=\{handleDrop\}/);
  assert.match(component, /inputRef\.current\?\.click\(\)/);
  assert.match(component, /aria-label="비교할 운동 영상 선택"/);
  assert.match(component, /disabled=\{!usable \|\| processing\}/);
});
test("comparison upload previews local video and cleans object URLs", () => {
  assert.match(component, /URL\.createObjectURL\(nextFile\)/);
  assert.match(component, /URL\.revokeObjectURL\(previewUrl\)/);
  assert.match(component, /className=\{styles\.userPreview\}/);
  assert.match(component, /className=\{styles\.removeButton\}/);
  assert.match(component, /className=\{styles\.changeButton\}/);
});
test("comparison upload keeps one-file validation and original analysis flow", () => {
  assert.match(component, /dropped\.length !== 1/);
  assert.match(component, /acceptedExtensions\.test\(nextFile\.name\)/);
  assert.match(component, /nextFile\.size > MAX_FILE_BYTES/);
  assert.match(component, /await api\.submit\(/);
  assert.match(style, /\.dropzone\[data-dragging="true"\]/);
});

test("changing or removing a comparison video clears the previous analysis", () => {
  assert.match(component, /setRun\(null\)/);
  assert.match(component, /function clearFile\(\)[\s\S]*?setRun\(null\)/);
});
