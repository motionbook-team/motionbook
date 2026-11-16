import assert from "node:assert/strict";
import test from "node:test";
import {
  isStudioModelReady,
  validateStudioModelResult,
} from "../src/services/studioModel.js";
import { validateReportResult } from "../src/services/analysisReport.js";

const analysisId = "00000000-0000-4000-8000-000000000022";
const run = { analysisId, exerciseId: "SQUAT" };
const result = {
  analysisId,
  exerciseId: "SQUAT",
  analysisMode: "MODEL_INFERENCE",
  modelFamily: "XGBOOST",
  modelVersion: "squat-v1",
  featureSchema: "pose-summary-v1",
  predictedLabel: "SHALLOW_DEPTH",
  confidence: 0.82,
  poseQuality: 0.9,
  feedback: ["동작 깊이를 확인하세요."],
};

test("Studio requires a registered XGBoost model", () => {
  assert.equal(
    isStudioModelReady({
      ready: true,
      modelFamily: "XGBOOST",
      modelVersion: "v1",
    }),
    true,
  );
  assert.equal(
    isStudioModelReady({
      ready: false,
      modelFamily: "XGBOOST",
      modelVersion: "v1",
    }),
    false,
  );
  assert.equal(
    isStudioModelReady({ ready: true, modelFamily: "TCN", modelVersion: "v1" }),
    false,
  );
  assert.equal(isStudioModelReady(null), false);
});

test("Studio and report accept model inference without invented score", () => {
  assert.equal(validateStudioModelResult(result, run), true);
  assert.equal(validateReportResult(result, analysisId), true);
  assert.equal(
    validateStudioModelResult({ ...result, analysisMode: "PRECISION" }, run),
    false,
  );
  assert.equal(
    validateStudioModelResult({ ...result, confidence: 1.2 }, run),
    false,
  );
  assert.equal(
    validateStudioModelResult({ ...result, modelVersion: "" }, run),
    false,
  );
  assert.equal(
    validateStudioModelResult({ ...result, poseQuality: -0.1 }, run),
    false,
  );
  assert.equal(
    validateReportResult(
      { ...result, analysisMode: "MODEL_INFERENCE", confidence: NaN },
      analysisId,
    ),
    false,
  );
});
