import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getPageTitle } from "../src/services/pageTitles.js";

test("main routes use descriptive titles for Chrome history", () => {
  const cases = [
    ["/", "", "홈 | MotionBook"],
    ["/library", "", "라이브러리 | MotionBook"],
    ["/compare", "?referenceId=123", "전문가 영상과 내 동작 비교 | MotionBook"],
    ["/expert/manage", "", "콘텐츠 관리 | MotionBook"],
    ["/videos/123", "", "영상 상세 | MotionBook"],
    ["/packages/123", "", "패키지 상세 | MotionBook"],
    ["/mypage", "", "마이페이지 | MotionBook"],
    ["/admin", "", "마이페이지 | MotionBook"],
    ["/admin/videos", "", "영상 분류 | MotionBook"],
    ["/admin/members/123", "", "회원 상세 | MotionBook"],
  ];
  for (const [path, query, title] of cases) {
    assert.equal(getPageTitle(path, query), title, path);
  }
});

test("query-driven history tabs have separate page titles", () => {
  assert.equal(getPageTitle("/history", ""), "운동 분석 기록 | MotionBook");
  assert.equal(
    getPageTitle("/history", "?tab=learning"),
    "구매한 콘텐츠 | MotionBook",
  );
  assert.equal(
    getPageTitle("/history", "?tab=analysis"),
    "운동 분석 기록 | MotionBook",
  );
});

test("app updates document title on path and query navigation", () => {
  const source = readFileSync(
    new URL("../src/App.jsx", import.meta.url),
    "utf8",
  );
  assert.match(
    source,
    /document\.title = getPageTitle\(location\.pathname, location\.search\)/,
  );
  assert.match(source, /\[location\.pathname, location\.search\]/);
});
