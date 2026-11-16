import assert from "node:assert/strict";
import test from "node:test";
import {
  validateReportResult,
  isCommonDetails,
  isUsableCommonReference,
} from "../src/services/analysisReport.js";
import { validatePrecisionResult } from "../src/services/studioPrecision.js";

const id = "00000000-0000-4000-8000-000000000011";
const common = {
  analysisId: id,
  analysisMode: "COMMON_COMPARISON",
  exerciseId: "EXERCISE_CUSTOM",
  score: 84.5,
  feedback: ["기준 영상과 팔꿈치 각도가 다릅니다."],
};
const precision = {
  ...common,
  analysisMode: "PRECISION",
  exerciseId: "PUSHUP",
};

test("공용 Report는 동일 분석 번호로 정밀·공통 분석을 모두 수용한다", () => {
  assert.equal(validateReportResult(common, id), true);
  assert.equal(validateReportResult(precision, id), true);
  assert.equal(
    validatePrecisionResult(precision, {
      analysisId: id,
      exerciseId: "PUSHUP",
    }),
    true,
  );
  assert.equal(
    validatePrecisionResult(common, {
      analysisId: id,
      exerciseId: "EXERCISE_CUSTOM",
    }),
    false,
  );
});

test("다른 번호·알 수 없는 엔진·잘못된 점수와 피드백은 거부한다", () => {
  assert.equal(
    validateReportResult({ ...common, analysisId: "other" }, id),
    false,
  );
  assert.equal(
    validateReportResult({ ...common, analysisMode: "UNKNOWN" }, id),
    false,
  );
  assert.equal(validateReportResult({ ...common, score: Infinity }, id), false);
  assert.equal(validateReportResult({ ...common, score: -1 }, id), false);
  assert.equal(validateReportResult({ ...common, feedback: [""] }, id), false);
  assert.equal(validateReportResult({ ...common, exerciseId: "" }, id), false);
  assert.equal(validateReportResult(null, id), false);
});

test("공통 분석의 상세 정보는 번호·모드·스키마가 일치할 때만 표시한다", () => {
  const details = {
    analysisId: id,
    schemaVersion: 2,
    analysisMode: "COMMON_COMPARISON",
    exerciseId: "EXERCISE_CUSTOM",
    confidence: 0.85,
    differences: [{ region: "KNEE", angleDifference: 12, severity: "LOW" }],
  };
  assert.equal(isCommonDetails(details, common), true);
  assert.equal(
    isCommonDetails({ ...details, analysisId: "other" }, common),
    false,
  );
  assert.equal(
    isCommonDetails({ ...details, analysisMode: "PRECISION" }, common),
    false,
  );
  assert.equal(
    isCommonDetails({ ...details, schemaVersion: 1 }, common),
    false,
  );
  assert.equal(isCommonDetails({ ...details, confidence: 2 }, common), false);
});

test("라이브러리 공통 분석은 무료·공개·준비 완료 영상만 접수 가능하다", () => {
  const ready = {
    referenceId: "ref-1",
    processingStatus: "READY",
    hidden: false,
    priceKrw: 0,
  };
  assert.equal(isUsableCommonReference(ready), true);
  assert.equal(isUsableCommonReference({ ...ready, priceKrw: 1000 }), false);
  assert.equal(isUsableCommonReference({ ...ready, hidden: true }), false);
  assert.equal(
    isUsableCommonReference({ ...ready, processingStatus: "PROCESSING" }),
    false,
  );
  assert.equal(isUsableCommonReference({ ...ready, referenceId: "" }), false);
});
