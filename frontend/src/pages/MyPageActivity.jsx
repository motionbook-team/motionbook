import { useEffect, useState } from "react";
import { Link } from "react-router";
import { fetchAnalysisHistory } from "../services/analysisHistory.js";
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
  if (!state)
    return (
      <p role="status">
        {analysis ? "운동 분석 활동" : "구매 콘텐츠"}을 불러오는 중입니다.
      </p>
    );
  const status = state.error?.status;
  return (
    <div role="alert">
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

export function MyPageActivityView({
  member,
  analysis,
  purchases,
  onAnalysisRetry,
  onPurchaseRetry,
}) {
  const activity = analysis?.data ? analysisActivity(analysis.data) : null;
  const bought = purchases?.data ? purchaseActivity(purchases.data) : null;
  return (
    <section className={styles.activity} aria-label="마이페이지 활동 요약">
      <div className={styles.activityHeading}>
        <div>
          <div className="eyeline">MY ACTIVITY</div>
          <h2>내 활동 요약</h2>
          <p>
            {member.nickname || member.email || "회원"}님의 운동과 구매
            기록입니다.
          </p>
        </div>
      </div>
      <div className={styles.activityGrid}>
        <section
          className={styles.activityPanel}
          aria-labelledby="analysis-activity-title"
        >
          <h3 id="analysis-activity-title">운동 분석 활동</h3>
          {!activity ? (
            <ResourceNotice
              state={analysis}
              analysis
              onRetry={onAnalysisRetry}
            />
          ) : (
            <>
              <p className={styles.activityNumber}>
                {activity.total === null
                  ? `최근 조회 ${analysis.data.items.length}건`
                  : `전체 ${activity.total}건`}
              </p>
              {activity.total === null && (
                <p>
                  첫 페이지 조회 범위이며 전체 분석 횟수는 확인할 수 없습니다.
                </p>
              )}
              <dl className={styles.activityCounts}>
                <div>
                  <dt>완료</dt>
                  <dd>{activity.completed}건</dd>
                </div>
                <div>
                  <dt>분석 중·대기</dt>
                  <dd>{activity.pending}건</dd>
                </div>
                <div>
                  <dt>실패</dt>
                  <dd>{activity.failed}건</dd>
                </div>
                <div>
                  <dt>비교 불가</dt>
                  <dd>{activity.notComparable}건</dd>
                </div>
              </dl>
              <h4>최근 점수가 있는 완료 분석</h4>
              {activity.scored ? (
                <p>
                  <strong className={styles.activityScore}>
                    {Math.round(activity.scored.score)}점
                  </strong>{" "}
                  ·
                  {exerciseNames[activity.scored.exerciseId] ||
                    activity.scored.exerciseId ||
                    "운동 미지정"}{" "}
                  ·
                  {activity.scored.analysisMode === "PRECISION"
                    ? "정밀 분석"
                    : "공통 비교 분석"}
                  <br />
                  <time dateTime={activity.scored.createdAt}>
                    {formatAnalysisDate(activity.scored.createdAt)}
                  </time>{" "}
                  <Link
                    to={
                      "/report?analysisId=" +
                      encodeURIComponent(activity.scored.analysisId)
                    }
                  >
                    상세 결과
                  </Link>
                </p>
              ) : (
                <p>조회 범위에 점수가 있는 완료 기록이 없습니다.</p>
              )}
              <h4>최근 운동 분석 기록</h4>
              {!activity.records.length ? (
                <p>아직 운동 분석 기록이 없습니다.</p>
              ) : (
                <ul className={styles.activityList}>
                  {activity.records.map((item) => (
                    <li key={item.analysisId}>
                      <span>
                        {exerciseNames[item.exerciseId] ||
                          item.exerciseId ||
                          "운동 미지정"}{" "}
                        · {analysisStatusLabels[item.status]}
                      </span>
                      <time dateTime={item.createdAt}>
                        {formatAnalysisDate(item.createdAt)}
                      </time>
                      <span>
                        {hasDiaryScore(item)
                          ? `${Math.round(item.score)}점`
                          : "점수 없음"}
                      </span>
                      {hasDiaryScore(item) && (
                        <Link
                          to={
                            "/report?analysisId=" +
                            encodeURIComponent(item.analysisId)
                          }
                        >
                          결과 보기
                        </Link>
                      )}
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
          <h3 id="purchase-activity-title">구매 콘텐츠</h3>
          {!bought ? (
            <ResourceNotice state={purchases} onRetry={onPurchaseRetry} />
          ) : (
            <>
              <p className={styles.activityNumber}>{bought.count}개</p>
              <p>
                전체 구매 내역의 환불 제외 상품 기준입니다. 패키지는 콘텐츠
                1개로 집계합니다.
              </p>
              <h4>최근 구매 콘텐츠</h4>
              {!bought.recent.length ? (
                <p>현재 이용 가능한 구매 콘텐츠가 없습니다.</p>
              ) : (
                <ul className={styles.activityList}>
                  {bought.recent.map((item) => (
                    <li key={item.purchaseId}>
                      <Link to={activityPurchaseLink(item)}>
                        {item.productName ||
                          (item.productType === "PACKAGE"
                            ? "운동 패키지"
                            : "구매 콘텐츠")}
                      </Link>
                      <time dateTime={item.purchasedAt}>
                        {formatAnalysisDate(item.purchasedAt)}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
              <p>학습 진행 데이터가 없어 학습 진행률은 표시하지 않습니다.</p>
            </>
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
      member={member}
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
