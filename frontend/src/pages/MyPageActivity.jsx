import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
  fetchAnalysisHistory,
  canOpenAnalysisReport,
  isPlankObservation,
} from "../services/analysisHistory.js";
import {
  analysisActivity,
  purchaseActivity,
  fetchActivityPurchases,
  activityPurchaseLink,
} from "../services/mypageActivity.js";
import { exerciseNames, hasDiaryScore } from "../services/motionDiary.js";
import { analysisStatusLabels } from "../services/analysisStatuses.js";
import { formatAnalysisDate } from "../data/analysisReport.js";
import styles from "./MyPage.module.css";

function ResourceNotice({ state, analysis, onRetry }) {
  if (!state) {
    return (
      <p role="status">
        {analysis ? "운동 분석 활동" : "구매 콘텐츠"}를 불러오는 중입니다.
      </p>
    );
  }
  const status = state.error?.status;
  return (
    <div className={styles.resourceNotice} role="alert">
      <p>
        {status === 401
          ? "로그인 세션이 만료되었습니다. 다시 로그인해 주세요."
          : status === 403
            ? "활동 정보를 조회할 권한이 없습니다."
            : analysis && [404, 405].includes(status)
              ? "분석 기록 API가 연결되지 않아 활동 요약과 점수를 확인할 수 없습니다."
              : `${analysis ? "운동 분석 활동" : "구매 콘텐츠"}을 불러오지 못했습니다.`}
      </p>
      {status === 401 && <Link to="/login">로그인</Link>}
      <button type="button" className="button light" onClick={onRetry}>
        다시 조회
      </button>
    </div>
  );
}

function SummaryCard({ label, value, detail }) {
  return (
    <article className={styles.summaryCard}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

export function MyPageActivityView({
  analysis,
  purchases,
  onAnalysisRetry,
  onPurchaseRetry,
}) {
  const activity = analysis?.data ? analysisActivity(analysis.data) : null;
  const bought = purchases?.data ? purchaseActivity(purchases.data) : null;
  const analysisCount = activity
    ? activity.total === null
      ? `${analysis.data.items.length}+`
      : activity.total
    : "—";
  const completedCount = activity ? activity.completed : "—";
  const purchaseCount = bought ? bought.count : "—";

  return (
    <section className={styles.activity} aria-label="마이페이지 활동 요약">
      <div className={styles.activityHeading}>
        <div>
          <div className={styles.sectionEyeline}>MY ACTIVITY</div>
          <h2>내 활동 요약</h2>
          <p>회원님의 운동 및 구매 기록을 한눈에 확인하세요.</p>
        </div>
      </div>

      <div className={styles.summaryGrid} aria-label="활동 통계">
        <SummaryCard
          label="운동 분석"
          value={analysisCount}
          detail={
            !activity
              ? analysis?.error
                ? "조회 실패"
                : "데이터 조회 중"
              : activity.total === null
                ? "최근 조회 범위 기준"
                : "전체 분석 기록"
          }
        />
        <SummaryCard
          label="구매 콘텐츠"
          value={purchaseCount}
          detail={
            !bought
              ? purchases?.error
                ? "조회 실패"
                : "데이터 조회 중"
              : "환불 제외 콘텐츠 기준"
          }
        />
        <SummaryCard
          label="완료 분석"
          value={completedCount}
          detail={
            !activity
              ? analysis?.error
                ? "조회 실패"
                : "데이터 조회 중"
              : activity.total === null
                ? "최근 조회 범위 기준"
                : "완료 상태 기록"
          }
        />
      </div>

      <div className={styles.activityGrid}>
        <section
          className={styles.activityPanel}
          aria-labelledby="analysis-activity-title"
        >
          <div className={styles.panelHeading}>
            <div>
              <span className={styles.panelEyeline}>TRAINING HISTORY</span>
              <h3 id="analysis-activity-title">최근 운동 활동</h3>
            </div>
            <Link
              className={styles.panelArrow}
              to="/history"
              aria-label="운동 기록 전체 보기"
            >
              ↗
            </Link>
          </div>
          {!activity ? (
            <ResourceNotice
              state={analysis}
              analysis
              onRetry={onAnalysisRetry}
            />
          ) : (
            <>
              <dl className={styles.activityCounts}>
                <div>
                  <dt>완료</dt>
                  <dd>{activity.completed}</dd>
                </div>
                <div>
                  <dt>진행 중</dt>
                  <dd>{activity.pending}</dd>
                </div>
                <div>
                  <dt>실패</dt>
                  <dd>{activity.failed}</dd>
                </div>
                <div>
                  <dt>비교 불가</dt>
                  <dd>{activity.notComparable}</dd>
                </div>
              </dl>
              {!activity.records.length ? (
                <p className={styles.emptyActivity}>
                  아직 운동 분석 기록이 없습니다.
                </p>
              ) : (
                <ul className={styles.activityList}>
                  {activity.records.map((item) => (
                    <li className={styles.activityItem} key={item.analysisId}>
                      <div className={styles.itemCopy}>
                        <strong>
                          {exerciseNames[item.exerciseId] ||
                            item.exerciseId ||
                            "운동 미지정"}
                        </strong>
                        <span>
                          {formatAnalysisDate(item.createdAt)}
                          {isPlankObservation(item)
                            ? " · 관측형 · 점수 미산출"
                            : hasDiaryScore(item)
                              ? ` · ${Math.round(item.score)}점`
                              : ""}
                        </span>
                      </div>
                      <div className={styles.itemActions}>
                        <span
                          className={`${styles.statusBadge} ${item.status === "COMPLETED" ? styles.statusActive : item.status === "FAILED" ? styles.statusRejected : styles.statusPending}`}
                        >
                          {analysisStatusLabels[item.status] || "상태 확인 중"}
                        </span>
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
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          <Link className={styles.activityMore} to="/history">
            운동 기록 전체 보기 ↗
          </Link>
        </section>

        <section
          className={styles.activityPanel}
          aria-labelledby="purchase-activity-title"
        >
          <div className={styles.panelHeading}>
            <div>
              <span className={styles.panelEyeline}>YOUR LIBRARY</span>
              <h3 id="purchase-activity-title">최근 구매 콘텐츠</h3>
            </div>
            <span className={styles.panelArrow} aria-hidden="true">
              ↗
            </span>
          </div>
          {!bought ? (
            <ResourceNotice state={purchases} onRetry={onPurchaseRetry} />
          ) : !bought.recent.length ? (
            <p className={styles.emptyActivity}>
              아직 구매한 콘텐츠가 없습니다.
            </p>
          ) : (
            <ul className={styles.activityList}>
              {bought.recent.map((item) => (
                <li className={styles.activityItem} key={item.purchaseId}>
                  <div className={styles.itemCopy}>
                    <strong>
                      <Link to={activityPurchaseLink(item)}>
                        {item.productName ||
                          (item.productType === "PACKAGE"
                            ? "운동 패키지"
                            : "구매 콘텐츠")}
                      </Link>
                    </strong>
                    <span>{formatAnalysisDate(item.purchasedAt)}</span>
                  </div>
                  <Link
                    className={styles.itemOpen}
                    to={activityPurchaseLink(item)}
                    aria-label="콘텐츠 열기"
                  >
                    ↗
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link className={styles.activityMore} to="/history?tab=learning">
            구매 내역 전체 보기 ↗
          </Link>
        </section>
      </div>
    </section>
  );
}

export default function MyPageActivity({ member }) {
  const [analysis, setAnalysis] = useState(null);
  const [purchases, setPurchases] = useState(null);
  const [analysisRevision, setAnalysisRevision] = useState(0);
  const [purchaseRevision, setPurchaseRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetchAnalysisHistory(0, 20, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setAnalysis({ data });
      },
      (error) => {
        if (!controller.signal.aborted) setAnalysis({ error });
      },
    );
    return () => controller.abort();
  }, [member.memberId, analysisRevision]);
  useEffect(() => {
    const controller = new AbortController();
    fetchActivityPurchases({ signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setPurchases({ data });
      },
      (error) => {
        if (!controller.signal.aborted) setPurchases({ error });
      },
    );
    return () => controller.abort();
  }, [member.memberId, purchaseRevision]);
  return (
    <MyPageActivityView
      analysis={analysis}
      purchases={purchases}
      onAnalysisRetry={() => {
        setAnalysis(null);
        setAnalysisRevision((value) => value + 1);
      }}
      onPurchaseRetry={() => {
        setPurchases(null);
        setPurchaseRevision((value) => value + 1);
      }}
    />
  );
}
