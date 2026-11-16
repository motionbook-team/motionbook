import { Link, useSearchParams } from "react-router";
import { useApp } from "../context/appContext.js";
import { useAuth } from "../context/authContext.js";
import { formatAnalysisDate } from "../data/analysisReport.js";
import styles from "./HistoryPage.module.css";

const mockRecords = [
  {
    id: "demo-squat-completed",
    exercise: "스쿼트",
    analyzedAt: "2026-11-12T14:30:00+09:00",
    status: "COMPLETED",
    score: 82,
  },
  {
    id: "demo-pushup-extracting",
    exercise: "푸시업",
    analyzedAt: "2026-11-11T18:20:00+09:00",
    status: "EXTRACTING",
  },
  {
    id: "demo-squat-queued",
    exercise: "스쿼트",
    analyzedAt: "2026-11-10T09:15:00+09:00",
    status: "QUEUED",
  },
  {
    id: "demo-pushup-failed",
    exercise: "푸시업",
    analyzedAt: "2026-11-09T11:20:00+09:00",
    status: "FAILED",
  },
];

const statusLabels = {
  QUEUED: "대기",
  EXTRACTING: "분석 중",
  COMPARING: "분석 중",
  COMPLETED: "완료",
  FAILED: "실패",
};

function HistoryRecords({ records, onBrowse }) {
  if (records.length === 0) {
    return (
      <div className="empty">
        <h2>아직 기록된 운동이 없습니다.</h2>
        <p>
          분석 서버와 기록 저장이 연결되면 이곳에서 운동 결과를 확인할 수
          있습니다.
        </p>
        <button className="button dark" onClick={onBrowse}>
          운동 둘러보기 ↗
        </button>
      </div>
    );
  }

  return (
    <ul className={styles.records} aria-label="운동 분석 기록">
      {records.map(({ id, exercise, analyzedAt, status, score }) => {
        const date = formatAnalysisDate(analyzedAt);
        return (
          <li key={id} className={styles.record}>
            <div>
              <h2>{exercise}</h2>
              {date && <time dateTime={analyzedAt}>{date}</time>}
            </div>
            <div className={styles.summary}>
              <span className={styles.status} data-status={status}>
                {statusLabels[status]}
              </span>
              {status === "COMPLETED" && Number.isFinite(score) && (
                <strong className={styles.score}>{score}점</strong>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default function HistoryPage() {
  const { go } = useApp();
  const { member, loading, error } = useAuth();
  const [params] = useSearchParams();
  const records = params.get("demo") === "empty" ? [] : mockRecords;

  return (
    <main className="shell inner-page history">
      <div className="eyeline">My movement</div>
      <h1>내 운동 기록</h1>
      {loading ? (
        <div className="empty" role="status">
          로그인 상태를 확인하고 있습니다.
        </div>
      ) : !member ? (
        <div className="empty">
          <h2>로그인이 필요합니다.</h2>
          {error && <p role="alert">{error}</p>}
          <p>로그인하면 운동 기록을 확인할 수 있습니다.</p>
          <Link className="button dark" to="/login">
            로그인 ↗
          </Link>
        </div>
      ) : (
        <>
          <p className="warning">
            시연용 기록 · 실제 운동 분석 내역은 연결 전입니다.
          </p>
          <HistoryRecords records={records} onBrowse={() => go("library")} />
        </>
      )}
    </main>
  );
}
