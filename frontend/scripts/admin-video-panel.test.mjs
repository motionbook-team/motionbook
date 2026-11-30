import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "../src/components/videos");
const panel = fs.readFileSync(path.join(root, "AdminVideoPanel.jsx"), "utf8");
const styles = fs.readFileSync(path.join(root, "AdminVideoPanel.css"), "utf8");

test("운동 분류 관리 화면은 대기·완료·전체 탭을 분리한다", () => {
  assert.match(panel, /value: "PENDING", label: "분류 대기"/);
  assert.match(panel, /value: "CLASSIFIED", label: "분류 완료"/);
  assert.match(panel, /value: "ALL", label: "전체 영상"/);
  assert.match(panel, /aria-selected=\{filter === tab\.value\}/);
});

test("영상 목록은 이름 검색, 운동군 필터와 페이지 이동을 제공한다", () => {
  assert.match(panel, /type="search"/);
  assert.match(panel, /nextFamilyFilter === "UNASSIGNED"/);
  assert.match(panel, /pageRows\.map/);
  assert.match(panel, /pageCount/);
});

test("분류 저장 후에는 다음 대기 영상으로 이동하고 기존 완료 분류는 유지한다", () => {
  assert.match(panel, /pendingBeforeSave\[currentQueueIndex \+ 1\]/);
  assert.match(panel, /await refresh\(nextPendingId, "PENDING"\)/);
  assert.match(panel, /분류 저장 후 다음 영상/);
  assert.match(panel, /await refresh\(selectedId, filter\)/);
});

test("AI 제안과 유사 영상은 접힌 보조 영역으로 두고 요청 시에만 유사 검색을 갱신한다", () => {
  assert.equal(
    (panel.match(/className="admin-classification-advanced"/g) ?? []).length,
    2,
  );
  assert.match(panel, /!similarityOpen/);
  assert.match(panel, /setSimilarityOpen\(event\.currentTarget\.open\)/);
});

test("분류 작업실은 데스크톱 분할 화면과 모바일 단일 열 레이아웃을 지원한다", () => {
  assert.match(styles, /grid-template-columns: minmax\(260px/);
  assert.match(styles, /@media \(max-width: 700px\)/);
  assert.match(styles, /grid-template-columns: 1fr/);
});
