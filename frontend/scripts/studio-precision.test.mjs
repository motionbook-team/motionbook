import assert from "node:assert/strict";
import test from "node:test";
import {
  isPrecisionSupported,
  isUsablePrecisionReference,
  validatePrecisionResult,
} from "../src/services/studioPrecision.js";

test("지원 종목에는 해당 종목의 분석기만 연결된다", () => {
  assert.equal(isPrecisionSupported("PUSHUP"), true);
  assert.equal(isPrecisionSupported("SQUAT"), true);
  assert.equal(isPrecisionSupported("PLANK"), false);
  assert.equal(isPrecisionSupported("CUSTOM"), false);
});

test("다른 운동, 준비되지 않은 기준 영상, 유료·비공개 영상은 제외한다", () => {
  const ready = {
    referenceId: "reference-1",
    exerciseId: "PUSHUP",
    priceKrw: 0,
    hidden: false,
    processingStatus: "READY",
  };
  assert.equal(isUsablePrecisionReference(ready, "PUSHUP"), true);
  assert.equal(isUsablePrecisionReference(ready, "SQUAT"), false);
  assert.equal(
    isUsablePrecisionReference(
      { ...ready, processingStatus: "PROCESSING" },
      "PUSHUP",
    ),
    false,
  );
  assert.equal(
    isUsablePrecisionReference({ ...ready, priceKrw: 1000 }, "PUSHUP"),
    false,
  );
  assert.equal(
    isUsablePrecisionReference({ ...ready, hidden: true }, "PUSHUP"),
    false,
  );
  assert.equal(isUsablePrecisionReference(null, "PUSHUP"), false);
});

test("종목별 분석 완료 결과만 수용한다", () => {
  const run = { analysisId: "analysis-1", exerciseId: "SQUAT" };
  const good = {
    analysisId: "analysis-1",
    analysisMode: "PRECISION",
    exerciseId: "SQUAT",
    score: 82.5,
    feedback: ["무릎 정렬을 확인해 주세요."],
    squatDetails: { depth: 0.75 },
  };
  assert.equal(validatePrecisionResult(good, run), true);
  assert.equal(
    validatePrecisionResult({ ...good, analysisId: "analysis-2" }, run),
    false,
  );
  assert.equal(
    validatePrecisionResult(
      { ...good, analysisMode: "COMMON_COMPARISON" },
      run,
    ),
    false,
  );
  assert.equal(
    validatePrecisionResult({ ...good, exerciseId: "PUSHUP" }, run),
    false,
  );
  assert.equal(validatePrecisionResult({ ...good, score: NaN }, run), false);
  assert.equal(validatePrecisionResult({ ...good, feedback: [] }, run), false);
  assert.equal(
    validatePrecisionResult({ ...good, feedback: [""] }, run),
    false,
  );
});
