import { adaptPlankReport } from "../../services/plankReportAdapter.js";
import {
  validateNarrativeSummary,
  validateNarrativeDetail,
} from "../../services/plankNarrative.js";
import PlankPerformanceNarrative, {
  PlankNarrativeBoundary,
  PlankNarrativeNotice,
} from "./PlankPerformanceNarrative.jsx";
import shared from "../../pages/ReportPage.module.css";
import styles from "./PlankAnalysisReport.module.css";

export function PlankReportContent({ result, status, narrativeState }) {
  const report = adaptPlankReport(result, status);
  if (!report.valid)
    return (
      <section className={`${shared.empty} ${styles.report}`} role="alert">
        <h1>플랭크 운동 분석 결과</h1>
        <p>{report.message}</p>
      </section>
    );
  const usable =
    ["COMPLETED", "NOT_COMPARABLE"].includes(status) &&
    validateNarrativeSummary(narrativeState?.summary, result);
  const summary = usable ? narrativeState.summary : null;
  const detail = !summary
    ? null
    : narrativeState.detail?.detail &&
        !validateNarrativeDetail(narrativeState.detail, summary)
      ? { status: "MISMATCH" }
      : narrativeState?.detail;
  return (
    <section
      className={`${styles.report} ${shared.report}`}
      aria-label="PLANK 관측형 분석 보고서"
    >
      <header className={styles.heading}>
        <div>
          <p className={styles.eyeline}>Analysis / Report</p>
          <h1>플랭크 운동 분석 결과</h1>
        </div>
        <div className={shared.heading}>
          <p className={styles.muted}>영상으로 살펴본 내 자세</p>
          <span
            className={`${shared.status} ${status === "COMPLETED" ? shared.completed : status === "FAILED" ? shared.failed : styles.withheldStatus}`}
          >
            {status === "COMPLETED"
              ? "분석 완료"
              : status === "FAILED"
                ? "분석 실패"
                : "영상 확인이 어려워요"}
          </span>
        </div>
      </header>
      <PlankNarrativeNotice
        state={narrativeState?.summary}
        retry={narrativeState?.refresh}
      />
      <PlankNarrativeNotice
        state={narrativeState?.notice}
        retry={narrativeState?.refresh}
      />
      {status !== "COMPLETED" && (
        <section
          className={shared.empty}
          role={status === "FAILED" ? "alert" : "status"}
        >
          <h2>
            {status === "FAILED"
              ? "분석을 완료하지 못했어요"
              : "자세를 충분히 확인하기 어려워요"}
          </h2>
          <p>
            {status === "FAILED"
              ? "잠시 뒤 다시 시도해 주세요."
              : "운동을 하지 않았거나 자세가 나빴다는 뜻은 아니에요."}
          </p>
        </section>
      )}
      <PlankPerformanceNarrative
        result={result}
        status={status}
        summary={summary}
        detail={detail}
        loadDetail={narrativeState?.loadDetail}
      />
    </section>
  );
}
export default function PlankAnalysisReport({
  result,
  status,
  memberId,
  narrativeSource,
}) {
  return (
    <PlankNarrativeBoundary
      result={result}
      status={status}
      memberId={memberId}
      source={narrativeSource}
    >
      {(narrativeState) => (
        <PlankReportContent
          result={result}
          status={status}
          narrativeState={narrativeState}
        />
      )}
    </PlankNarrativeBoundary>
  );
}
