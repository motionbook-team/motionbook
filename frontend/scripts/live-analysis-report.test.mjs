import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
});
after(() => vite.close());
const { SquatDetailsSection } = await vite.ssrLoadModule(
  "/src/pages/LiveAnalysisReport.jsx",
);

const precision = { exerciseId: "SQUAT", analysisMode: "PRECISION" };
const squatDetails = {
  basicScore: 95,
  expertScore: 80,
  repetitions: { completed: 9, shallow: 0, incomplete: 1 },
};

function render(result) {
  return renderToStaticMarkup(createElement(SquatDetailsSection, { result }));
}

test("renders precision squat component scores and all repetition counts", () => {
  const html = render({ ...precision, squatDetails });
  for (const item of [
    "기본 자세 점수 · 95점",
    "전문가 비교 점수 · 80점",
    "완료 · 9회",
    "얕은 시도 · 0회",
    "미완료 · 1회",
  ]) {
    assert.ok(html.includes(item), item);
  }
});

test("renders measured zero and distinguishes missing and null values", () => {
  const html = render({
    ...precision,
    squatDetails: {
      basicScore: 0,
      repetitions: { completed: null, shallow: 0 },
    },
  });
  for (const item of [
    "기본 자세 점수 · 0점",
    "전문가 비교 점수 · 정보 없음",
    "완료 · 정보 없음",
    "얕은 시도 · 0회",
    "미완료 · 정보 없음",
  ]) {
    assert.ok(html.includes(`<li>${item}</li>`), item);
  }
  const noRepetitions = render({
    ...precision,
    squatDetails: { repetitions: null },
  });
  assert.ok(noRepetitions.includes("<li>얕은 시도 · 정보 없음</li>"));
});

test("hides the section without details or outside precision squat results", () => {
  assert.equal(render(precision), "");
  assert.equal(render({ ...precision, squatDetails: null }), "");
  assert.equal(
    render({ ...precision, exerciseId: "PUSHUP", squatDetails }),
    "",
  );
  assert.equal(
    render({ ...precision, analysisMode: "COMMON_COMPARISON", squatDetails }),
    "",
  );
});
