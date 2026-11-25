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
const {
  ReportFeedbackSection,
  ReportResultError,
  SquatDetailsSection,
  ReportScore,
} = await vite.ssrLoadModule("/src/pages/LiveAnalysisReport.jsx");
const { analysisApi } = await vite.ssrLoadModule("/src/services/analyses.js");
const { validateReportResult } = await vite.ssrLoadModule(
  "/src/services/analysisReport.js",
);

const precision = { exerciseId: "SQUAT", analysisMode: "PRECISION" };
test("non-squat common feedback keeps repetition prefixes, fractions and duplicates", async () => {
  const { getFeedbackSections } = await vite.ssrLoadModule(
    "/src/data/analysisReport.js",
  );
  for (const exerciseId of ["PUSHUP", "PLANK"]) {
    const feedback = [
      "1회차 · 자세를 확인해요 12.7°",
      "1회차 · 자세를 확인해요 12.7°",
    ];
    const original = structuredClone(feedback);
    const html = renderToStaticMarkup(
      createElement(ReportFeedbackSection, {
        result: { exerciseId, analysisMode: "COMMON_COMPARISON", feedback },
      }),
    );
    assert.equal(html.split("1회차 · 자세를 확인해요 12.7°").length, 3);
    assert.ok(!html.includes("상세 측정값 보기"));
    assert.deepEqual(
      getFeedbackSections({ feedback: { strengths: feedback } }, exerciseId)[0]
        .messages,
      feedback,
    );
    assert.deepEqual(feedback, original);
  }
});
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
    assert.ok(
      new RegExp(
        `<h[23][^>]*>(?:<span[^>]*>.*?</span>)?${heading}</h[23]>`,
      ).test(html),
      heading,
    );
  }
  for (const message of [
    "Strength",
    "Improvement",
    "Tip",
    "Comparison",
    "Other",
  ]) {
    assert.equal(
      html.split(`<li>${message}</li>`).length,
      message === "Strength" ? 3 : 2,
      message,
    );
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

test("rounds displayed scores only and preserves original result data", () => {
  const result = Object.freeze({
    ...precision,
    score: 83.7797955,
    squatDetails: Object.freeze({
      basicScore: 97.013,
      expertScore: 70.546591,
      repetitions: Object.freeze({ completed: 9, shallow: 0, incomplete: 1 }),
    }),
  });
  const before = JSON.stringify(result);
  assert.equal(
    renderToStaticMarkup(createElement(ReportScore, { value: result.score })),
    "84",
  );
  const html = render(result);
  assert.ok(html.includes("기본 자세 점수 · 97점"));
  assert.ok(html.includes("전문가 비교 점수 · 71점"));
  assert.ok(html.includes("완료 · 9회"));
  assert.equal(JSON.stringify(result), before);
  for (const [value, expected] of [
    [77.6, "78"],
    [45.6, "46"],
    [0, "0"],
    [null, "정보 없음"],
    [undefined, "정보 없음"],
    [NaN, "정보 없음"],
    [Infinity, "정보 없음"],
    ["83.7", "정보 없음"],
  ]) {
    assert.equal(
      renderToStaticMarkup(createElement(ReportScore, { value })),
      expected,
    );
  }
});

test("simplifies repetition feedback per section without changing source results", () => {
  const result = {
    ...precision,
    score: 83.7797955,
    squatDetails: {
      ...squatDetails,
      feedback: {
        strengths: [
          "1회차 · 안정적이에요",
          "2회차 · 안정적이에요",
          "13회차 · 안정적이에요",
          "3회차 · 무릎이 안정적이에요",
        ],
        improvements: [
          "1회차 · 더 깊게 앉으세요",
          "2회차 · 더 깊게 앉으세요",
          "3회차 · 안정적이에요",
          "중간 1회차 · 설명은 유지",
        ],
        tips: ["천천히 연습하세요"],
        expertComparison: [
          "전문가 비교 · 무릎 각도 유사도 85.0점. 하강 12.3°, 상승 4.5°",
          "전문가 비교 · 상체 기울기 유사도 73.6점",
          "전문가 비교 · 깊이 유사도 85.7점. 차이 2.5%",
          "전문가 비교 · 타이밍 유사도 87.9점. 차이 3.1%",
        ],
      },
    },
  };
  const original = structuredClone(result);
  const html = renderFeedback(result);
  assert.ok(!/(?:1|2|3|13)회차 · (?:안정|무릎|더 깊게)/.test(html));
  assert.equal(html.split("<li>안정적이에요</li>").length, 3);
  assert.equal(html.split("<li>더 깊게 앉으세요</li>").length, 2);
  for (const text of [
    "무릎이 안정적이에요",
    "중간 1회차 · 설명은 유지",
    "천천히 연습하세요",
    "무릎 움직임 85점",
    "하강 12.3°, 상승 4.5°",
    "상체 자세 74점",
    "스쿼트 깊이 86점",
    "차이 2.5%",
    "동작 속도 88점",
    "차이 3.1%",
  ]) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(!html.includes("유사도"));
  assert.deepEqual(result, original);
});

test("rounds stored analysis scores and expert text without rounding measurements", () => {
  const result = {
    ...precision,
    score: 91.806429,
    squatDetails: {
      basicScore: 97.09299999999999,
      expertScore: 86.519858,
      repetitions: { completed: 2, shallow: 0, incomplete: 0 },
      feedback: {
        strengths: ["1회차 · 안정적이에요", "2회차 · 안정적이에요"],
        improvements: [
          "1회차 · 천천히 내려가세요",
          "2회차 · 천천히 내려가세요",
        ],
        tips: ["호흡을 유지하세요"],
        expertComparison: [
          "전문가 비교 · 상체 기울기 유사도 94.9점. 평균 각도 차이는 하강 1.8°, 상승 1.8°였어요.",
          "전문가 비교 · 타이밍 유사도 80.6점. 평균 시간 차이는 하강 24.8%, 상승 4.3%였어요.",
        ],
      },
    },
  };
  const original = structuredClone(result);
  assert.equal(
    renderToStaticMarkup(createElement(ReportScore, { value: result.score })),
    "92",
  );
  const scores = render(result);
  assert.ok(scores.includes("기본 자세 점수 · 97점"));
  assert.ok(scores.includes("전문가 비교 점수 · 87점"));
  const html = renderFeedback(result);
  assert.ok(
    html.includes("상체 자세 95점") &&
      html.includes("평균 각도 차이는 하강 1.8°, 상승 1.8°"),
  );
  assert.ok(
    html.includes("동작 속도 81점") &&
      html.includes("평균 시간 차이는 하강 24.8%, 상승 4.3%"),
  );
  assert.doesNotMatch(html, /회차|유사도|94\.9점|80\.6점/);
  assert.equal(html.split("<li>안정적이에요</li>").length, 2);
  assert.equal(html.split("<li>천천히 내려가세요</li>").length, 2);
  assert.deepEqual(result, original);
});

test("squat expert cards keep accessible scores, original fractions and native disclosures", () => {
  const result = {
    ...precision,
    squatDetails: {
      feedback: {
        expertComparison: [
          "전문가 비교 · 무릎 각도 유사도 85.4점. 평균 각도 차이 9.8°, 3.7°였어요.",
          "전문가 비교 · 상체 기울기 유사도 94.9점",
        ],
      },
    },
  };
  const original = structuredClone(result);
  const html = renderFeedback(result);
  assert.equal((html.match(/<article/g) ?? []).length, 2);
  assert.match(html, /aria-label="무릎 움직임 85점"/);
  assert.match(html, /<progress max="100" value="85"/);
  assert.match(html, /상체 자세 95점/);
  assert.match(html, /<details><summary>상세 측정값 보기<\/summary>/);
  assert.ok(!html.includes("<details open"));
  assert.ok(html.includes("9.8°, 3.7°"));
  assert.ok(!html.includes("전문가 비교 ·"));
  assert.deepEqual(result, original);
});

test("missing squat feedback is empty, mixed notices need matching posture evidence, and duplicate tips are omitted", () => {
  assert.match(renderFeedback(precision), /표시할 자세 피드백이 없어요/);
  const unrelated = renderFeedback({
    ...precision,
    squatDetails: {
      feedback: {
        strengths: ["상체가 안정적이에요"],
        improvements: ["무릎을 확인해요"],
        tips: ["무릎을 확인해요"],
      },
    },
  });
  assert.ok(!unrelated.includes("반복 동작마다 자세가 달라"));
  assert.equal(unrelated.split("무릎을 확인해요").length, 2);
  const mixed = renderFeedback({
    ...precision,
    squatDetails: {
      feedback: {
        strengths: ["상체가 안정적이에요"],
        improvements: ["상체를 확인해요"],
      },
    },
  });
  assert.ok(mixed.includes("반복 동작마다 자세가 달라"));
});
