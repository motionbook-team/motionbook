import { useEffect, useState } from "react";
import { Link } from "react-router";
import RepeatAnalysisLink from "./RepeatAnalysisLink.jsx";
import {
  fetchAnalysisHistory,
  canOpenAnalysisReport,
  isPlankObservation,
} from "../../services/analysisHistory.js";
import { analysisStatusLabels } from "../../services/analysisStatuses.js";
import { formatAnalysisDate } from "../../data/analysisReport.js";
import {
  diaryRecords,
  diarySummary,
  exerciseNames,
  fetchDiaryFeedback,
  hasDiaryScore,
  summarizeDiaryFeedback,
} from "../../services/motionDiary.js";
import styles from "../../pages/HistoryPage.module.css";

const names = exerciseNames;

export function AnalysisHistoryView({
  loading,
  error,
  data,
  onRetry,
  onPrevious,
  onNext,
  filtered = false,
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
            : error.status === 404 || error.status === 405
              ? "운동 분석 기록 조회 기능이 아직 서버에 연결되지 않았습니다."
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
                  {isPlankObservation(item)
                    ? "관측형 · 점수 미산출"
                    : !hasDiaryScore(item)
                      ? "점수 없음"
                      : `${Math.round(item.score)}점`}
                </strong>
                {canOpenAnalysisReport(item) && (
                  <Link
                    to={
                      "/report?analysisId=" +
                      encodeURIComponent(item.analysisId)
                    }
                  >
                    결과 보기
                  </Link>
                )}
                <RepeatAnalysisLink analysis={item} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.notice}>
          <h2>
            {filtered
              ? "현재 페이지에 선택한 종목의 기록이 없습니다."
              : data.page > 0
                ? "현재 페이지에 분석 기록이 없습니다."
                : "아직 기록된 운동이 없습니다."}
          </h2>
          <p>
            {filtered
              ? "다른 페이지나 운동 종목도 확인해 주세요."
              : "로그인한 상태에서 요청한 공통·정밀 분석 기록이 표시됩니다."}
          </p>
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

export function DiaryFeedbackView({ record, state, onRetry }) {
  if (!record)
    return <p>완료된 분석이 없어 최근 피드백을 표시할 수 없습니다.</p>;
  const summary =
    state?.feedbackSummary ??
    summarizeDiaryFeedback({ ...record, feedback: state?.feedback });
  return (
    <>
      <p>
        {names[record.exerciseId] || record.exerciseId || "운동 미지정"} ·{" "}
        {formatAnalysisDate(record.createdAt)}
      </p>
      {!state ? (
        <p role="status">최근 피드백을 불러오는 중입니다.</p>
      ) : state.error ? (
        <div role="alert">
          <p>최근 피드백을 불러오지 못했습니다.</p>
          <button type="button" className="button light" onClick={onRetry}>
            피드백 다시 조회
          </button>
        </div>
      ) : summary.sections.length ? (
        <>
          {summary.sections.map(({ key, title, messages }) => (
            <div key={key}>
              {title && <h3>{title}</h3>}
              <ul>
                {messages.map((text, index) => (
                  <li key={index}>{text}</li>
                ))}
              </ul>
            </div>
          ))}
          {summary.total > 5 && (
            <p>
              중복을 정리한 {summary.total}개 중 5개를 표시합니다. 나머지
              피드백은 상세 분석 결과에서 확인하세요.
            </p>
          )}
        </>
      ) : (
        <p>저장된 피드백이 없습니다.</p>
      )}
      <Link to={"/report?analysisId=" + encodeURIComponent(record.analysisId)}>
        전체 피드백·상세 결과 보기
      </Link>
      <RepeatAnalysisLink analysis={record} />
    </>
  );
}

function DiaryFeedback({ record }) {
  const [state, setState] = useState(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!record) return;
    const controller = new AbortController();
    fetchDiaryFeedback(record, { signal: controller.signal }).then(
      ({ feedback, feedbackSummary }) => {
        if (!controller.signal.aborted)
          setState({ id: record.analysisId, feedback, feedbackSummary });
      },
      () => {
        if (!controller.signal.aborted)
          setState({ id: record.analysisId, error: true });
      },
    );
    return () => controller.abort();
  }, [record, revision]);
  return (
    <DiaryFeedbackView
      record={record}
      state={state?.id === record?.analysisId ? state : null}
      onRetry={() => {
        setState(null);
        setRevision((value) => value + 1);
      }}
    />
  );
}

export function MotionDiaryView({
  data,
  tab = "analysis",
  exercise,
  onExercise,
  ...viewProps
}) {
  if (!data || viewProps.loading || viewProps.error)
    return <AnalysisHistoryView data={data} {...viewProps} />;
  const items = diaryRecords(data.items, exercise);
  const summary = diarySummary(items);
  const exercises = [
    ...new Set(data.items.map((item) => item.exerciseId).filter(Boolean)),
  ].sort();
  // Keep a selected exercise available when navigating to a page without it.
  if (exercise && exercise !== "ALL" && !exercises.includes(exercise))
    exercises.push(exercise);
  return (
    <div className={styles.diary}>
      <div className={styles.diaryToolbar}>
        <label htmlFor="diary-exercise">운동 종목</label>
        <select
          id="diary-exercise"
          value={exercise}
          onChange={(event) => onExercise(event.target.value)}
        >
          <option value="ALL">전체 종목</option>
          {exercises.map((id) => (
            <option key={id} value={id}>
              {names[id] || id}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="button light"
          onClick={viewProps.onRetry}
        >
          기록 새로고침
        </button>
      </div>
      <p className={styles.scopeNote}>
        {data.page + 1}페이지에서 불러온 {data.items.length}건 중 {items.length}
        건 표시. 필터·최근 점수·피드백은 현재 페이지 기준이며 전체 분석 횟수나
        전체 성장 추이를 뜻하지 않습니다.
      </p>
      {tab === "analysis" ? (
        <AnalysisHistoryView
          data={{ ...data, items }}
          filtered={exercise !== "ALL"}
          {...viewProps}
        />
      ) : (
        <>
          <section
            className={styles.notice}
            aria-label={tab === "growth" ? "성장 리포트" : "비교 분석"}
          >
            <h2>
              {tab === "growth"
                ? "최근 분석 점수"
                : "이전 분석과 최근 분석 비교"}
            </h2>
            {tab === "growth" &&
              (summary.latest ? (
                <>
                  <strong className={styles.latestScore}>
                    {Math.round(summary.latest.score)}
                    <small>점</small>
                  </strong>
                  <p>
                    {names[summary.latest.exerciseId] ||
                      summary.latest.exerciseId ||
                      "운동 미지정"}{" "}
                    ·
                    {summary.latest.analysisMode === "PRECISION"
                      ? "정밀 분석"
                      : "공통 비교 분석"}{" "}
                    ·{formatAnalysisDate(summary.latest.createdAt)}
                  </p>
                  <Link
                    to={
                      "/report?analysisId=" +
                      encodeURIComponent(summary.latest.analysisId)
                    }
                  >
                    최근 점수 상세 결과
                  </Link>
                  <RepeatAnalysisLink analysis={summary.latest} />
                </>
              ) : (
                <p>현재 조회 범위에 점수가 있는 완료 기록이 없습니다.</p>
              ))}
            <h3>점수 변화 그래프 · 비교 상태</h3>
            <p role="status">{summary.comparisonReason}</p>
            <p>
              같은 종목·기준 영상·분석 방식·채점 기준이 확인된 기록만
              비교합니다.
            </p>
            <p>
              분석 중·실패·비교 불가·점수 없는 기록은 점수 계산에 포함하지
              않습니다.
            </p>
          </section>
          <nav className={styles.summary} aria-label="분석 기록 페이지">
            <button
              type="button"
              disabled={data.page === 0}
              onClick={viewProps.onPrevious}
            >
              이전
            </button>
            <span>{data.page + 1}페이지</span>
            <button
              type="button"
              disabled={!data.hasMore}
              onClick={viewProps.onNext}
            >
              다음
            </button>
          </nav>
        </>
      )}
      {!items.length && data.items.length > 0 && (
        <p>
          현재 페이지에 선택한 종목의 기록이 없습니다. 다른 페이지도 확인해
          주세요.
        </p>
      )}
      <section className={styles.notice} aria-label="최근 피드백">
        <h2>최근 피드백</h2>
        <DiaryFeedback
          key={summary.feedbackRecord?.analysisId ?? "empty"}
          record={summary.feedbackRecord}
        />
      </section>
    </div>
  );
}

export default function AnalysisHistorySection({ memberId, tab = "analysis" }) {
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState(null);
  const [exercise, setExercise] = useState("ALL");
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
    <MotionDiaryView
      tab={tab}
      exercise={exercise}
      onExercise={setExercise}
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
