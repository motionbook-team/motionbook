import assert from "node:assert/strict";
import test from "node:test";
import { findExpertsByName } from "../src/pages/expertDirectory.js";

const experts = [{ name: "김하늘" }, { name: "김지우" }, { name: "Alex Lee" }];

test("빈 검색어와 공백 검색어는 목록을 원래 순서대로 반환한다", () => {
  assert.deepEqual(findExpertsByName(experts, ""), experts);
  assert.deepEqual(findExpertsByName(experts, "  "), experts);
});

test("이름의 일부가 일치하는 전문가를 순서대로 반환한다", () => {
  assert.deepEqual(findExpertsByName(experts, "김"), experts.slice(0, 2));
});

test("검색어의 앞뒤 공백과 영문 대소문자를 무시한다", () => {
  assert.deepEqual(findExpertsByName(experts, "  lEE "), [experts[2]]);
});

test("한글의 조합형이 달라도 같은 이름으로 검색한다", () => {
  assert.deepEqual(findExpertsByName(experts, "하늘".normalize("NFD")), [
    experts[0],
  ]);
});

test("검색 결과나 원본 목록이 비어 있으면 빈 배열을 반환한다", () => {
  assert.deepEqual(findExpertsByName(experts, "박"), []);
  assert.deepEqual(findExpertsByName([], ""), []);
});
