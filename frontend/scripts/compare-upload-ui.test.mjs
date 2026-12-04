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

test("analysis breadcrumb links every segment to an existing destination", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const packageDetail = readFileSync(
    new URL("../src/pages/PackageDetailPage.jsx", import.meta.url),
    "utf8",
  );
  const videoDetail = readFileSync(
    new URL("../src/pages/ReferenceDetailPage.jsx", import.meta.url),
    "utf8",
  );
  const navigation = readFileSync(
    new URL("../src/pages/memberNavigation.js", import.meta.url),
    "utf8",
  );
  assert.match(component, /<Link to="\/library">LIBRARY<\/Link>/);
  assert.match(
    component,
    /<Link to=\{videoPath\} state=\{videoState\}>[\s\S]*VIDEO/,
  );
  assert.match(
    component,
    /<Link to=\{analysisPath\} aria-current="page">[\s\S]*ANALYSIS/,
  );
  assert.match(
    component,
    /getAnalysisVideoReturnPath\(\s*referenceId,\s*requestedVideoPath/,
  );
  assert.match(navigation, /getAnalysisVideoReturnPath/);
  assert.match(
    packageDetail,
    /<nav className="motion-breadcrumb" aria-label="Breadcrumb">[\s\S]*className="motion-breadcrumb-link"[\s\S]*LIBRARY[\s\S]*motion-breadcrumb-divider[\s\S]*motion-breadcrumb-current[\s\S]*VIDEO DETAIL[\s\S]*<\/nav>/,
  );
  assert.doesNotMatch(
    packageDetail,
    /<Link to="\/library">라이브러리<\/Link>[\s\S]*<span> \/ 영상 상세<\/span>/,
  );
  assert.match(
    packageDetail,
    /state:\s*\{[\s\S]*returnTo:\s*"\/packages\/" \+ id[\s\S]*selectedVideoId:\s*current\.referenceId/,
  );
  assert.match(
    packageDetail,
    /location\.state\?\.selectedVideoId \|\| searchParams\.get\("videoId"\)/,
  );
  assert.doesNotMatch(
    packageDetail,
    /returnTo:\s*"\/packages\/" \+ id \+ "\?videoId="/,
  );
  assert.match(
    component,
    /const requestedVideoPath = location\.state\?\.returnTo/,
  );
  assert.match(component, /<Link to=\{videoPath\} state=\{videoState\}>/);
  assert.doesNotMatch(component, /compareReturnParams\.set\("returnTo"/);
  assert.match(
    packageDetail,
    /content\.videos\.findIndex\([\s\S]*video\.referenceId === selectedVideoId/,
  );
  assert.match(videoDetail, /returnTo: "\/videos\/" \+ video\.referenceId/);
  assert.doesNotMatch(component, /<Link to="\/library\?view=videos">VIDEO/);
  assert.match(
    component,
    /const analysisParams = new URLSearchParams\(params\)[\s\S]*analysisParams\.set\("mode", mode\)[\s\S]*const analysisPath = analysisParams\.toString\(\)/,
  );
  assert.match(app, /path="\/library"/);
  assert.match(app, /path="\/videos\/:id"/);
  assert.match(app, /path="\/compare"/);
});

test("common analysis heading is concise and its explanatory subtitle is removed", () => {
  const pageTitles = readFileSync(
    new URL("../src/services/pageTitles.js", import.meta.url),
    "utf8",
  );
  assert.match(component, /"AI 동작 분석"/);
  assert.doesNotMatch(
    component,
    /전문가 기준 동작과 내 영상을 비교해 움직임의 차이를 분석합니다/,
  );
  assert.match(pageTitles, /"\/compare": "AI 동작 분석"/);
});

test("video detail navigation remains available with English labels and explicit styling", () => {
  const detail = readFileSync(
    new URL("../src/pages/ReferenceDetailPage.jsx", import.meta.url),
    "utf8",
  );
  const detailStyle = readFileSync(
    new URL("../src/pages/ReferenceDetailPage.css", import.meta.url),
    "utf8",
  );
  const managePanel = readFileSync(
    new URL("../src/components/videos/VideoManagePanel.jsx", import.meta.url),
    "utf8",
  );
  const manageStyle = readFileSync(
    new URL(
      "../src/components/videos/VideoManagePanel.module.css",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(detail, /LIBRARY/);
  assert.match(detail, /VIDEO DETAIL/);
  assert.match(
    detailStyle,
    /main\.motion-detail nav\.motion-breadcrumb > a\.motion-breadcrumb-link/,
  );
  assert.match(managePanel, /VIEW VIDEO/);
  assert.match(managePanel, /className=\{styles\.videoDetailLink\}/);
  assert.match(manageStyle, /\.videoActions \.videoDetailLink/);
});
