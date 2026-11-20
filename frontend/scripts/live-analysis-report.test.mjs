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
const { ReportFeedbackSection, ReportResultError, SquatDetailsSection } =
  await vite.ssrLoadModule("/src/pages/LiveAnalysisReport.jsx");
const { analysisApi } = await vite.ssrLoadModule("/src/services/analyses.js");
const { validateReportResult } = await vite.ssrLoadModule(
  "/src/services/analysisReport.js",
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

function renderFeedback(result) {
  return renderToStaticMarkup(createElement(ReportFeedbackSection, { result }));
}

test("groups precision squat feedback and displays repeated messages only once", () => {
  const html = renderFeedback({
    ...precision,
    feedback: ["Strength", "Comparison", "Other", "Other"],
    squatDetails: {
      feedback: {
        strengths: ["Strength", "Strength"],
        improvements: ["Strength", "Improvement"],
        tips: ["Tip"],
        expertComparison: ["Comparison"],
      },
    },
  });
  for (const heading of [
    "잘한 점",
    "개선할 점",
    "다음 운동 팁",
    "전문가 영상 비교 피드백",
    "AI 피드백",
  ]) {
    assert.ok(html.includes(`<h3>${heading}</h3>`), heading);
  }
  for (const message of [
    "Strength",
    "Improvement",
    "Tip",
    "Comparison",
    "Other",
  ]) {
    assert.equal(html.split(`<li>${message}</li>`).length, 2, message);
  }
});

test("keeps flat feedback for older squat results and ignores empty feedback", () => {
  for (const feedback of [undefined, { strengths: [], improvements: null }]) {
    const html = renderFeedback({
      ...precision,
      squatDetails: { feedback },
      feedback: ["전문가 비교 · 기존 메시지", "전문가 비교 · 기존 메시지"],
    });
    assert.equal((html.match(/<li>/g) ?? []).length, 1);
    assert.ok(html.includes("<li>전문가 비교 · 기존 메시지</li>"));
    assert.ok(!html.includes("<h3>"));
  }
  assert.ok(!renderFeedback(precision).includes("<li>"));
});

test("keeps flat feedback for common, Studio and non-squat precision results", () => {
  for (const mode of ["COMMON_COMPARISON", "MODEL_INFERENCE", "PRECISION"]) {
    const html = renderFeedback({
      ...precision,
      analysisMode: mode,
      exerciseId: mode === "PRECISION" ? "PUSHUP" : "SQUAT",
      squatDetails: { feedback: { strengths: ["Detailed"] } },
      feedback: ["Original"],
    });
    assert.ok(html.includes("<li>Original</li>"));
    assert.ok(
      html.includes(
        mode === "COMMON_COMPARISON" ? "비교 피드백" : "자세 피드백",
      ),
    );
    assert.ok(!html.includes("Detailed"));
    assert.ok(!html.includes("<h3>"));
  }
});

const resultErrorCases = [
  [
    401,
    "분석 결과를 조회하려면 로그인이 필요합니다. 로그인 상태를 확인해 주세요.",
  ],
  [403, "해당 분석 결과에 접근할 권한이 없습니다."],
  [
    404,
    "분석 결과를 찾을 수 없습니다. 분석 번호를 확인하거나 다시 분석해 주세요.",
  ],
  [
    409,
    "아직 조회할 수 있는 완료된 분석 결과가 없습니다. 분석 상태를 확인한 뒤 다시 시도해 주세요.",
  ],
  [500, "결과를 조회하지 못했습니다."],
];

for (const [status, message] of resultErrorCases) {
  test(`formats result HTTP ${status} without forwarding server text`, async (t) => {
    t.mock.method(globalThis, "fetch", async () =>
      Response.json({ message: "private server diagnostics" }, { status }),
    );
    await assert.rejects(analysisApi.result("test-id"), (error) => {
      assert.equal(error.status, status);
      const html = renderToStaticMarkup(
        createElement(ReportResultError, { error }),
      );
      assert.ok(html.includes(message));
      assert.ok(html.includes("다시 조회"));
      assert.ok(!html.includes("private server diagnostics"));
      return true;
    });
  });
}

test("uses a safe fallback for a network failure", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("private network diagnostics");
  });
  await assert.rejects(analysisApi.result("test-id"), (error) => {
    const html = renderToStaticMarkup(
      createElement(ReportResultError, { error }),
    );
    assert.ok(html.includes("결과를 조회하지 못했습니다."));
    assert.ok(!html.includes("private network diagnostics"));
    return true;
  });
});

test("accepts a successful result from the existing API client", async (t) => {
  const result = {
    ...precision,
    analysisId: "test-id",
    score: 87.5,
    feedback: ["Strength"],
    squatDetails,
  };
  t.mock.method(globalThis, "fetch", async () => Response.json(result));
  const response = await analysisApi.result(result.analysisId);
  assert.deepEqual(response, result);
  assert.ok(validateReportResult(response, result.analysisId));
  assert.ok(render(response).includes("완료 · 9회"));
  assert.ok(renderFeedback(response).includes("<li>Strength</li>"));
});
