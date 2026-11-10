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

export function getReportDemo(exerciseId, scenario) {
  const report = reports.get(exerciseId);
  if (!report || scenario === "empty") return emptyReport;
  if (scenario === "failed" && report.failedRecord) {
    return { ...report, records: [report.failedRecord, ...report.records] };
  }
  return report;
}
