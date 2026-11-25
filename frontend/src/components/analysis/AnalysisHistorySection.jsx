import { useEffect, useState } from "react";
import { Link } from "react-router";
import { fetchAnalysisHistory } from "../../services/analysisHistory.js";
import { analysisStatusLabels } from "../../services/analysisStatuses.js";
import { formatAnalysisDate } from "../../data/analysisReport.js";
import styles from "../../pages/HistoryPage.module.css";

const names = { SQUAT: "스쿼트", PUSHUP: "푸쉬업", PLANK: "플랭크" };

export function AnalysisHistoryView({
  loading,
  error,
  data,
  onRetry,
  onPrevious,
  onNext,
}) {
  if (loading)
    return (
      <p role="status" className={styles.notice}>
        운동 분석 기록을 불러오는 중입니다.
      </p>
    );
  if (error)
    return (
      <div role="alert" className={styles.notice}>
        <p>
          {error.status === 401
            ? "로그인 세션이 만료되었습니다. 다시 로그인해 주세요."
            : error.status === 403
              ? "운동 분석 기록을 조회할 권한이 없습니다."
              : "운동 분석 기록을 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요."}
        </p>
        {error.status === 401 && <Link to="/login">로그인</Link>}
        <button type="button" className="button light" onClick={onRetry}>
          다시 조회
        </button>
      </div>
    );
  if (!data) return null;
  return (
    <>
      {data.items.length ? (
        <ul className={styles.records} aria-label="운동 분석 기록">
          {data.items.map((item) => (
            <li key={item.analysisId} className={styles.record}>
              <div>
                <h2>
                  {names[item.exerciseId] || item.exerciseId || "운동 미지정"}
                </h2>
                <p>
                  {item.analysisMode === "PRECISION"
                    ? "정밀 분석"
                    : "공통 비교 분석"}
                </p>
                <time dateTime={item.createdAt}>
                  분석 요청 · {formatAnalysisDate(item.createdAt)}
                </time>
                {item.finishedAt && (
                  <p>
                    <time dateTime={item.finishedAt}>
                      분석 종료 · {formatAnalysisDate(item.finishedAt)}
                    </time>
                  </p>
                )}
              </div>
              <div className={styles.summary}>
                <span className={styles.status} data-status={item.status}>
                  {analysisStatusLabels[item.status]}
                </span>
                <strong className={styles.score}>
                  {item.score === null
                    ? "점수 없음"
                    : `${Math.round(item.score)}점`}
                </strong>
                {item.status === "COMPLETED" && item.score !== null && (
                  <Link
                    to={
                      "/report?analysisId=" +
                      encodeURIComponent(item.analysisId)
                    }
                  >
                    결과 보기
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.notice}>
          <h2>아직 기록된 운동이 없습니다.</h2>
          <p>로그인한 상태에서 요청한 공통·정밀 분석 기록이 표시됩니다.</p>
          <Link className="button dark" to="/library">
            운동 둘러보기
          </Link>
        </div>
      )}
      <nav className={styles.summary} aria-label="분석 기록 페이지">
        <button type="button" disabled={data.page === 0} onClick={onPrevious}>
          이전
        </button>
        <span>{data.page + 1}페이지</span>
        <button type="button" disabled={!data.hasMore} onClick={onNext}>
          다음
        </button>
      </nav>
    </>
  );
}

export default function AnalysisHistorySection({ memberId }) {
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchAnalysisHistory(page, 20, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setState({ memberId, page, data });
      },
      (error) => {
        if (!controller.signal.aborted) setState({ memberId, page, error });
      },
    );
    return () => controller.abort();
  }, [memberId, page, revision]);
  const current =
    state?.memberId === memberId && state.page === page ? state : null;
  return (
    <AnalysisHistoryView
      loading={!current}
      error={current?.error}
      data={current?.data}
      onRetry={() => {
        setState(null);
        setRevision((value) => value + 1);
      }}
      onPrevious={() => setPage((value) => Math.max(0, value - 1))}
      onNext={() => {
        if (current?.data?.hasMore) setPage((value) => value + 1);
      }}
    />
  );
}
