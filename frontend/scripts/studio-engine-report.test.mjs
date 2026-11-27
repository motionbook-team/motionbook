import test from "node:test";
import assert from "node:assert/strict";
import {
  isStudioEngineResult,
  loadStudioEngineReport,
  STUDIO_REPORT_PREFIX,
} from "../src/services/studioEngineReport.js";

const real = {
  status: "COMPLETED",
  researchOnly: true,
  modelName: "YOLO26n + kinematic8",
  predictedLabel: "ERROR",
  poseCoverage: 1,
  modelMetrics: { sampledFrames: 65, validFrames: 65, elbowP10Degrees: 124.23 },
};

test("actual engine output is recognized without requiring invented score", () => {
  assert.equal(isStudioEngineResult(real), true);
  assert.equal(Object.hasOwn(real, "score"), false);
  assert.equal(
    isStudioEngineResult({ ...real, predictedLabel: "UNKNOWN" }),
    false,
  );
  assert.equal(
    isStudioEngineResult({ ...real, modelMetrics: { sampledFrames: 0 } }),
    false,
  );
});
test("knee-supported variation cannot masquerade as normal standard pushup", () => {
  const variation = {
    ...real,
    predictedLabel: "UNSUPPORTED_VARIANT",
    classificationApplicable: false,
    movementType: "KNEE_PUSHUP_SUSPECTED",
    errorProbability: null,
    movementEvidence: { suspected: true, supportPostureFraction: 1 },
  };
  assert.equal(isStudioEngineResult(variation), true);
  assert.equal(
    isStudioEngineResult({
      ...variation,
      movementEvidence: { suspected: false },
    }),
    false,
  );
  assert.equal(
    isStudioEngineResult({ ...variation, classificationApplicable: true }),
    false,
  );
});
test("verified geometry advice is preserved but unsupported labels are rejected", () => {
  const hipCue = {
    ...real,
    coaching: {
      code: "HIP_LOW_SUSPECTED",
      message: "엉덩이를 조금 들어주세요.",
      verifiedAccuracy: false,
    },
    postureChecks: {
      hipAlignment: { hipLowSuspected: true, visibleFrames: 87 },
    },
    poseTrace: [
      {
        time: 0,
        sides: [
          [
            [0.2, 0.3, 0.8],
            [0.4, 0.4, 0.9],
            [0.8, 0.5, 0.8],
          ],
        ],
      },
    ],
  };
  assert.equal(isStudioEngineResult(hipCue), true);
  assert.equal(
    isStudioEngineResult({
      ...hipCue,
      predictedLabel: "REVIEW_NEEDED",
      classificationApplicable: false,
    }),
    true,
  );
  assert.equal(
    isStudioEngineResult({
      ...hipCue,
      predictedLabel: "REVIEW_NEEDED",
      classificationApplicable: true,
    }),
    false,
  );
});
test("two independent corrections survive report validation", () => {
  const cues = [
    {
      code: "HIP_LOW_SUSPECTED",
      message: "Lift hips",
      reason: "Hip below line",
    },
    {
      code: "SHALLOW_DEPTH_SUSPECTED",
      message: "Lower torso",
      reason: "Limited descent",
    },
  ];
  const combined = {
    ...real,
    predictedLabel: "REVIEW_NEEDED",
    classificationApplicable: false,
    coachingItems: cues,
    coaching: null,
  };
  assert.equal(isStudioEngineResult(combined), true);
  assert.equal(combined.coachingItems.length, 2);
  assert.equal(
    isStudioEngineResult({ ...combined, coachingItems: [], coaching: null }),
    false,
  );
});
test("high-hip cue is accepted while an unknown cue alone is rejected", () => {
  const high = {
    ...real,
    predictedLabel: "REVIEW_NEEDED",
    classificationApplicable: false,
    coachingItems: [
      {
        code: "HIP_HIGH_SUSPECTED",
        message: "Lower hips",
        reason: "High hip alignment",
      },
    ],
  };
  assert.equal(isStudioEngineResult(high), true);
  assert.equal(
    isStudioEngineResult({
      ...high,
      coachingItems: [{ code: "UNSUPPORTED_ERROR", message: "unsupported" }],
    }),
    false,
  );
});
test("extreme elbow flare cue is accepted with multiple corrections", () => {
  const flare = {
    ...real,
    predictedLabel: "REVIEW_NEEDED",
    classificationApplicable: false,
    coachingItems: [
      {
        code: "SHALLOW_DEPTH_SUSPECTED",
        message: "Lower torso",
        reason: "Shallow bend",
      },
      {
        code: "ELBOW_FLARE_SUSPECTED",
        message: "Bring elbows closer",
        reason: "Wide elbows",
      },
    ],
    coaching: null,
  };
  assert.equal(isStudioEngineResult(flare), true);
  assert.equal(flare.coachingItems.length, 2);
  assert.equal(
    isStudioEngineResult({ ...flare, coachingItems: [{ code: "FAKE_ERROR" }] }),
    false,
  );
});
test("all eight independently checked fault types can be rendered as review reports", () => {
  const types = [
    "HIP_LOW_SUSPECTED",
    "HIP_HIGH_SUSPECTED",
    "SHALLOW_DEPTH_SUSPECTED",
    "ELBOW_FLARE_SUSPECTED",
    "ELBOW_TUCKED_SUSPECTED",
    "LOWER_BODY_ONLY_SUSPECTED",
    "ARM_ASYMMETRY_SUSPECTED",
    "HEAD_ALIGNMENT_SUSPECTED",
  ];
  for (const code of types) {
    const report = {
      ...real,
      predictedLabel: "REVIEW_NEEDED",
      classificationApplicable: false,
      coaching: null,
      coachingItems: [
        { code, message: "Experimental feedback", reason: "Measured geometry" },
      ],
    };
    assert.equal(isStudioEngineResult(report), true, code);
  }
  const invalid = {
    ...real,
    predictedLabel: "REVIEW_NEEDED",
    classificationApplicable: false,
    coaching: null,
    coachingItems: [{ code: "UNSUPPORTED_CUE", message: "fake" }],
  };
  assert.equal(isStudioEngineResult(invalid), false);
});
test("missing or tampered session reports do not fall back to demo", () => {
  globalThis.sessionStorage = { getItem: () => null };
  assert.equal(loadStudioEngineReport("invalid"), null);
  const id = "00000000-0000-4000-8000-000000000001";
  assert.equal(loadStudioEngineReport(id), null);
  const tampered = {
    id,
    createdAt: "2026-11-23",
    filename: "x.mp4",
    result: { ...real, poseCoverage: -1 },
  };
  globalThis.sessionStorage = {
    getItem: (key) =>
      key === STUDIO_REPORT_PREFIX + id ? JSON.stringify(tampered) : null,
  };
  assert.equal(loadStudioEngineReport(id), null);
});
