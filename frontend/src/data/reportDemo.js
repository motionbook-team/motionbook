import {
  failedSquatRecord,
  squatRecords,
  squatScoreCriteria,
} from "./squatReportMock.js";

// demoData.js의 화면용 운동 ID를 사용합니다. 이 구조는 프론트 내부 표시용입니다.
export const defaultReportExerciseId = 1;

const reports = new Map([
  [
    defaultReportExerciseId,
    {
      criteria: squatScoreCriteria,
      records: squatRecords.map((record) => ({
        ...record,
        measurements: [
          { label: "반복", value: record.repetitions, unit: "회" },
        ],
      })),
      failedRecord: failedSquatRecord,
    },
  ],
]);

const emptyReport = { criteria: [], records: [] };

const reportStates = {
  QUEUED: {
    label: "분석 대기",
    message: "분석 요청을 받았어요. 잠시 기다려 주세요.",
  },
  EXTRACTING: {
    label: "자세 추출 중",
    message: "영상에서 운동 자세를 추출하고 있어요.",
  },
  COMPARING: {
    label: "동작 비교 중",
    message: "전문가 동작과 비교하고 있어요.",
  },
  COMPLETED: { label: "분석 완료" },
  FAILED: {
    label: "분석 실패",
    message: "분석에 실패했어요. 안내 메시지를 확인해 주세요.",
  },
  UNKNOWN: {
    label: "상태 확인 불가",
    message: "현재 분석 상태를 확인할 수 없어요.",
  },
};

export function getReportState(record) {
  if (!record) return null;
  const status =
    typeof record.status === "string" ? record.status.toUpperCase() : "";
  const key = Object.hasOwn(reportStates, status) ? status : "UNKNOWN";
  return {
    key,
    ...reportStates[key],
    // 화면에 미리 작성한 시연 사유만 표시하고 외부 오류 원문은 노출하지 않습니다.
    reason: record === failedSquatRecord ? failedSquatRecord.reason : undefined,
  };
}

const demoProgressStates = new Map([
  ["queued", "QUEUED"],
  ["extracting", "EXTRACTING"],
  ["comparing", "COMPARING"],
  ["unknown", "UNKNOWN"],
]);

export function getReportDemo(exerciseId, scenario) {
  const report = reports.get(exerciseId);
  if (!report || scenario === "empty") return emptyReport;
  if (demoProgressStates.has(scenario)) {
    return {
      criteria: [],
      records: [
        {
          id: `demo-${scenario}`,
          exercise: report.records[0].exercise,
          status: demoProgressStates.get(scenario),
        },
      ],
    };
  }
  if (scenario === "failed" && report.failedRecord) {
    return { ...report, records: [report.failedRecord, ...report.records] };
  }
  return report;
}
