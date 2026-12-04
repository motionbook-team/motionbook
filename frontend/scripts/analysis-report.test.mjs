import assert from "node:assert/strict";
import test from "node:test";
import {
  validateReportResult,
  isCommonDetails,
  isUsableCommonReference,
} from "../src/services/analysisReport.js";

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
  assert.equal(validateReportResult({ ...precision, score: 101 }, id), false);
  assert.equal(validateReportResult({ ...precision, feedback: [] }, id), false);
  assert.equal(validateReportResult({ ...common, exerciseId: null }, id), true);
  assert.equal(
    validateReportResult(
      { ...precision, exerciseId: null, analysisMode: "PRECISION" },
      id,
    ),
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
  assert.equal(
    isUsableCommonReference({ ...ready, priceKrw: 1000 }, true),
    true,
  );
  assert.equal(
    isUsableCommonReference({ ...ready, priceKrw: 1000 }, false),
    false,
  );
  assert.equal(isUsableCommonReference({ ...ready, hidden: true }), false);
  assert.equal(
    isUsableCommonReference({ ...ready, processingStatus: "PROCESSING" }),
    false,
  );
  assert.equal(isUsableCommonReference({ ...ready, referenceId: "" }), false);
});

import {
  formatAnalysisDate,
  getFeedbackSections,
  getReportScores,
  toAnalysisReport,
} from "../src/data/analysisReport.js";
import { getReportDemo, getReportState } from "../src/data/reportDemo.js";

const squatResponse = {
  schemaVersion: 1,
  analysisId: "a8306308-b616-4f05-a9ce-a9b3d3ab4c16",
  exerciseId: "SQUAT",
  score: 87.5,
  feedback: ["상체가 안정적이에요.", "전문가 비교 · 깊이 차이"],
  squatDetails: {
    finalScore: 85,
    basicScore: 95,
    expertScore: 80,
    repetitions: { completed: 9, shallow: 0, incomplete: 1 },
    feedback: {
      strengths: ["상체가 안정적이에요."],
      improvements: ["깊이를 확인해 보세요."],
      tips: ["천천히 내려가 보세요."],
      expertComparison: ["전문가 비교 · 깊이 차이"],
    },
  },
};

test("스쿼트 응답을 화면용 기록으로 변환한다", () => {
  const report = toAnalysisReport(squatResponse);
  assert.equal(report.id, squatResponse.analysisId);
  assert.equal(report.exerciseId, "SQUAT");
  assert.equal(report.exercise, "스쿼트");
  assert.equal(report.status, "completed");
  assert.equal(report.totalScore, 87.5);
  assert.equal(report.basicScore, 95);
  assert.equal(report.expertScore, 80);
  assert.deepEqual(report.feedback, squatResponse.squatDetails.feedback);
  assert.deepEqual(report.repetitions, {
    completed: 9,
    shallow: 0,
    incomplete: 1,
  });
  assert.deepEqual(report.measurements, [
    { label: "완료", value: 9, unit: "회" },
    { label: "얕은 시도", value: 0, unit: "회" },
    { label: "미완료", value: 1, unit: "회" },
  ]);
  assert.equal("scores" in report, false);
  assert.equal("analyzedAt" in report, false);
});

test("상세 정보가 없는 푸시업은 총점과 공통 피드백을 보존한다", () => {
  const report = toAnalysisReport({
    analysisId: squatResponse.analysisId,
    exerciseId: "PUSHUP",
    score: 0,
    feedback: ["동작 범위를 확인해 보세요."],
  });
  assert.equal(report.exercise, "푸시업");
  assert.equal(report.totalScore, 0);
  assert.equal(report.basicScore, undefined);
  assert.equal(report.expertScore, undefined);
  assert.equal(report.repetitions, undefined);
  assert.deepEqual(report.measurements, []);
  assert.deepEqual(report.feedback, {});
  assert.deepEqual(report.feedbackMessages, ["동작 범위를 확인해 보세요."]);
});

test("선택 점수와 횟수의 누락, null, 0을 구분한다", () => {
  const report = toAnalysisReport({
    ...squatResponse,
    squatDetails: {
      basicScore: null,
      expertScore: 0,
      repetitions: { completed: null, shallow: 0 },
      feedback: { strengths: [], improvements: null },
    },
  });
  assert.equal(report.basicScore, null);
  assert.equal(report.expertScore, 0);
  assert.equal(report.repetitions.completed, null);
  assert.equal(report.repetitions.incomplete, undefined);
  assert.deepEqual(report.measurements, [
    { label: "얕은 시도", value: 0, unit: "회" },
  ]);
  assert.deepEqual(report.feedback, { strengths: [], improvements: null });
  assert.equal(
    toAnalysisReport({ ...squatResponse, squatDetails: {} }).expertScore,
    undefined,
  );
  assert.equal(
    toAnalysisReport({ ...squatResponse, squatDetails: { repetitions: null } })
      .repetitions,
    null,
  );
  assert.deepEqual(
    toAnalysisReport({ ...squatResponse, squatDetails: null }).measurements,
    [],
  );
});

test("기존 Mock 기록, 세부 점수, 실패 및 빈 상태를 유지한다", () => {
  const demo = getReportDemo(1);
  assert.equal(demo.records.length, 3);
  assert.equal(demo.criteria.length, 4);
  assert.equal(demo.records[0].scores.depth, 26);
  assert.equal(demo.records[0].feedback.expertComparison.length, 4);
  assert.deepEqual(demo.records[0].measurements, [
    { label: "반복", value: 3, unit: "회" },
  ]);
  assert.equal(getReportDemo(1, "failed").records[0].status, "failed");
  assert.deepEqual(getReportDemo(1, "empty").records, []);
  assert.deepEqual(getReportDemo(0).records, []);
});

test("표시용 점수는 실제 총점을 우선하고 Mock 배점은 합산한다", () => {
  const { records, criteria } = getReportDemo(1);
  assert.equal(getReportScores(records[0], criteria).score, 82);
  const report = toAnalysisReport(squatResponse);
  const scores = getReportScores(report, criteria);
  assert.equal(scores.score, 87.5);
  assert.equal(scores.maxScore, 100);
  assert.deepEqual(
    scores.breakdown.map(({ value }) => value),
    [95, 80],
  );
  assert.equal(
    getReportScores({ ...records[0], totalScore: 0 }, criteria).score,
    0,
  );
  assert.equal(
    getReportScores({ ...records[0], totalScore: NaN }, criteria).score,
    null,
  );
  assert.equal(getReportScores({}, criteria).score, null);
});

test("분석 일시는 확인 가능한 값만 표시한다", () => {
  const report = toAnalysisReport(squatResponse);
  assert.equal(formatAnalysisDate(report.analyzedAt), null);
  for (const analyzedAt of [null, "", "잘못된 날짜"]) {
    assert.equal(formatAnalysisDate(analyzedAt), null);
    assert.equal(
      toAnalysisReport({ ...squatResponse, analyzedAt }).analyzedAt,
      undefined,
    );
  }
  const analyzedAt = "2026-11-10T14:30:00+09:00";
  assert.equal(
    toAnalysisReport({ ...squatResponse, analyzedAt }).analyzedAt,
    analyzedAt,
  );
  assert.ok(formatAnalysisDate(analyzedAt));
});

test("실제 세부 점수와 횟수가 없으면 숨기고 실제 0은 보존한다", () => {
  const empty = toAnalysisReport({ ...squatResponse, squatDetails: null });
  assert.deepEqual(getReportScores(empty, []).breakdown, []);
  assert.deepEqual(empty.measurements, []);
  const zero = toAnalysisReport({
    ...squatResponse,
    squatDetails: {
      basicScore: null,
      expertScore: 0,
      repetitions: { completed: 0 },
    },
  });
  assert.deepEqual(
    getReportScores(zero, []).breakdown.map(({ value }) => value),
    [0],
  );
  assert.deepEqual(zero.measurements, [
    { label: "완료", value: 0, unit: "회" },
  ]);
});

test("피드백 그룹의 null을 건너뛰고 미분류 공통 피드백을 표시한다", () => {
  const report = toAnalysisReport({
    ...squatResponse,
    squatDetails: {
      feedback: { strengths: null, improvements: ["깊이를 확인해 보세요."] },
    },
    feedback: ["공통 문구", "깊이를 확인해 보세요."],
  });
  assert.deepEqual(
    getFeedbackSections(report, "SQUAT").map(({ key, messages }) => [
      key,
      messages,
    ]),
    [
      ["improvements", ["깊이를 확인해 보세요."]],
      ["general", ["공통 문구"]],
    ],
  );
  const common = toAnalysisReport({
    ...squatResponse,
    exerciseId: "PUSHUP",
    feedback: ["동작 안내"],
  });
  assert.deepEqual(
    getFeedbackSections(common, "PUSHUP").map(({ key }) => key),
    ["general"],
  );

  const { records } = getReportDemo(1);
  assert.deepEqual(
    getFeedbackSections(records[0], "SQUAT").map(({ key }) => key),
    ["strengths", "improvements", "tips", "expert-comparison"],
  );
  const sections = getFeedbackSections(
    toAnalysisReport(squatResponse),
    "SQUAT",
  );
  assert.equal(sections.at(-1).messages.length, 1);
  assert.equal(
    sections.some(({ key }) => key === "general"),
    false,
  );
});

test("시연 URL별 진행 상태에는 점수와 피드백이 없고 완료 기록은 유지된다", () => {
  const cases = [
    ["queued", "QUEUED", "분석 요청을 받았어요. 잠시 기다려 주세요."],
    ["extracting", "EXTRACTING", "영상에서 운동 자세를 추출하고 있어요."],
    ["comparing", "COMPARING", "전문가 동작과 비교하고 있어요."],
    ["unknown", "UNKNOWN", "현재 분석 상태를 확인할 수 없어요."],
  ];
  for (const [scenario, key, message] of cases) {
    const { records, criteria } = getReportDemo(1, scenario);
    const record = records[0];
    assert.equal(getReportState(record).key, key);
    assert.equal(getReportState(record).message, message);
    assert.equal(getReportScores(record, criteria).score, null);
    assert.deepEqual(getFeedbackSections(record, "SQUAT"), []);
  }
  const { records, criteria } = getReportDemo(1, "completed");
  assert.equal(getReportState(records[0]).key, "COMPLETED");
  assert.equal(getReportScores(records[0], criteria).score, 82);
});

test("실패 시연 사유를 유지하고 외부 오류 원문과 알 수 없는 상태를 안전하게 처리한다", () => {
  const [failed] = getReportDemo(1, "failed").records;
  assert.equal(getReportState(failed).key, "FAILED");
  assert.equal(getReportState(failed).reason, failed.reason);
  assert.equal(
    getReportState({ status: "FAILED", reason: "internal error" }).reason,
    undefined,
  );
  assert.equal(getReportState({}).key, "UNKNOWN");
  assert.equal(getReportState({ status: "constructor" }).key, "UNKNOWN");
  assert.equal(getReportState(getReportDemo(1, "empty").records[0]), null);
});
