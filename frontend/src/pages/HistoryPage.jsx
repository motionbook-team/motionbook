import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { commerceApi } from "../services/commerce.js";
import {
  purchaseApi,
  refundReasons,
  refundRequest,
} from "../services/purchases.js";
import { useApp } from "../context/appContext.js";
import { useAuth } from "../context/authContext.js";
import { formatAnalysisDate } from "../data/analysisReport.js";
import styles from "./HistoryPage.module.css";
import AnalysisHistorySection from "../components/analysis/AnalysisHistorySection.jsx";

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

export function PurchaseEntry({ item, onRefund }) {
  const [refundOpen, setRefundOpen] = useState(false);
  const [paymentOrderId, setPaymentOrderId] = useState(null);
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const isPackage = item.productType === "PACKAGE";
  const refunded = item.status === "REFUNDED";
  const available = item.status === "COMPLETED";
  const destination = isPackage
    ? "/packages/" + item.productId
    : "/videos/" + (item.referenceIds?.[0] || item.productId);

  async function submitRefund(event) {
    event.preventDefault();
    if (pending.current || !available) return;
    let body;
    try {
      body = refundRequest(reason, detail);
    } catch (failure) {
      setActionError(failure.message);
      return;
    }
    pending.current = true;
    setBusy(true);
    setActionError("");
    try {
      await onRefund(item.purchaseId, body);
      setRefundOpen(false);
    } catch (failure) {
      setActionError(failure.message);
      setPaymentOrderId(failure.paymentOrderId || null);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <li className={styles.purchase}>
      <div className={styles.purchaseInfo}>
        <div className={styles.purchaseHeading}>
          <span className={styles.purchaseType}>
            {isPackage ? "운동 패키지" : "단일 영상"}
          </span>
          <span className={styles.purchaseStatus} data-status={item.status}>
            {refunded ? "환불 완료" : available ? "구매 완료" : item.status}
          </span>
        </div>
        <h2>{item.productName || (isPackage ? "운동 패키지" : "단일 영상")}</h2>
        <p>
          {item.purchasedAt && (
            <>구매일 {formatAnalysisDate(item.purchasedAt)} · </>
          )}
          {Number(item.amountKrw).toLocaleString("ko-KR")}원
          {item.referenceIds && <> · 영상 {item.referenceIds.length}개</>}
        </p>
        {refunded && (
          <p className={styles.refundCompleted}>
            {item.refundedAt
              ? "환불일 " + formatAnalysisDate(item.refundedAt)
              : "환불 처리 완료"}
            {item.refundReason
              ? " · " + (refundReasons[item.refundReason] || item.refundReason)
              : ""}
          </p>
        )}
      </div>
      {available && (
        <div className={styles.purchaseActions}>
          <Link className={styles.purchaseLink} to={destination}>
            {isPackage ? "패키지 보기" : "영상 보기"}
            <span aria-hidden="true">→</span>
          </Link>
          <button
            type="button"
            className={styles.refundToggle}
            disabled={busy}
            aria-expanded={refundOpen}
            onClick={() => {
              setRefundOpen((current) => !current);
              setActionError("");
            }}
          >
            {refundOpen ? "환불 취소" : "환불하기"}
          </button>
        </div>
      )}
      {refundOpen && available && (
        <form className={styles.refundForm} onSubmit={submitRefund}>
          <strong>이 구매 건 환불</strong>
          <p>환불을 확정하면 결제된 해당 상품의 시청 권한이 해제됩니다.</p>
          <label htmlFor={"refund-reason-" + item.purchaseId}>환불 사유</label>
          <select
            id={"refund-reason-" + item.purchaseId}
            value={reason}
            required
            disabled={busy}
            onChange={(event) => {
              setReason(event.target.value);
              setActionError("");
            }}
          >
            <option value="">사유 선택</option>
            {Object.entries(refundReasons).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
          {reason === "OTHER" && (
            <>
              <label htmlFor={"refund-detail-" + item.purchaseId}>
                상세 사유 (1~500자)
              </label>
              <textarea
                id={"refund-detail-" + item.purchaseId}
                value={detail}
                required
                disabled={busy}
                maxLength={500}
                rows={3}
                onChange={(event) => setDetail(event.target.value)}
              />
            </>
          )}
          {actionError && (
            <p role="alert" className={styles.refundError}>
              {actionError}
            </p>
          )}
          {paymentOrderId && (
            <Link to={"/payments/kakaopay/" + paymentOrderId}>
              카카오페이 환불 상태 확인·복구
            </Link>
          )}
          <div className={styles.refundFormActions}>
            <button
              type="button"
              disabled={busy}
              onClick={() => setRefundOpen(false)}
            >
              취소
            </button>
            <button
              type="submit"
              disabled={
                busy || !reason || (reason === "OTHER" && !detail.trim())
              }
            >
              {busy ? "처리 중…" : "환불 확정"}
            </button>
          </div>
        </form>
      )}
    </li>
  );
}

function PurchasedContents() {
  const [purchases, setPurchases] = useState(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let alive = true;
    Promise.all([purchaseApi.history(), commerceApi.purchases()])
      .then(([history, contents]) => {
        if (!alive) return;
        const byId = new Map(contents.map((item) => [item.purchaseId, item]));
        setPurchases(
          history.map((purchase) => ({
            ...byId.get(purchase.purchaseId),
            ...purchase,
          })),
        );
        setError("");
      })
      .catch((failure) => {
        if (alive) setError(failure.message);
      });
    return () => {
      alive = false;
    };
  }, [revision]);

  async function handleRefund(purchaseId, body) {
    const updated = await purchaseApi.refund(purchaseId, body);
    setPurchases((current) =>
      current.map((item) =>
        item.purchaseId === purchaseId ? { ...item, ...updated } : item,
      ),
    );
  }

  if (error)
    return (
      <div className={styles.notice} role="alert">
        <p>구매 내역을 불러오지 못했습니다. {error}</p>
        <button
          className="button light"
          type="button"
          onClick={() => {
            setPurchases(null);
            setError("");
            setRevision((value) => value + 1);
          }}
        >
          다시 시도
        </button>
      </div>
    );
  if (!purchases)
    return (
      <p role="status" className={styles.notice}>
        구매 내역을 불러오는 중입니다.
      </p>
    );
  if (!purchases.length)
    return (
      <div className={styles.notice}>
        <h2>구매한 콘텐츠가 없습니다.</h2>
        <p>구매한 영상과 패키지는 이곳에서 확인할 수 있습니다.</p>
        <Link className="button dark" to="/library">
          라이브러리 둘러보기
        </Link>
      </div>
    );
  return (
    <ul className={styles.purchases} aria-label="콘텐츠별 구매 및 환불 내역">
      {purchases.map((item) => (
        <PurchaseEntry
          key={item.purchaseId}
          item={item}
          onRefund={handleRefund}
        />
      ))}
    </ul>
  );
}

export default function HistoryPage() {
  const { go } = useApp();
  const { member, loading, error } = useAuth();
  const [params, setParams] = useSearchParams();
  const demo = ["records", "empty"].includes(params.get("demo"));
  const records = params.get("demo") === "empty" ? [] : mockRecords;
  const tabs = [
    ["analysis", "운동 분석 기록"],
    ["growth", "성장 리포트"],
    ["comparison", "비교 분석"],
    ["learning", "구매한 콘텐츠"],
  ];
  const tab = tabs.some(([id]) => id === params.get("tab"))
    ? params.get("tab")
    : "analysis";

  function changeTab(nextTab) {
    const next = new URLSearchParams(params);
    if (nextTab === "analysis") next.delete("tab");
    else next.set("tab", nextTab);
    setParams(next);
  }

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
          <p>
            {tab === "learning"
              ? "로그인하면 구매한 콘텐츠를 확인할 수 있습니다."
              : "로그인하면 운동 기록을 확인할 수 있습니다."}
          </p>
          <Link
            className="button dark"
            to="/login"
            state={{
              from: tab === "analysis" ? "/history" : "/history?tab=" + tab,
            }}
          >
            로그인 ↗
          </Link>
        </div>
      ) : (
        <>
          <div
            className={styles.historyTabs}
            role="tablist"
            aria-label="내 운동 기록 구분"
            onKeyDown={(event) => {
              const buttons = [
                ...event.currentTarget.querySelectorAll('[role="tab"]'),
              ];
              const index = buttons.indexOf(event.target);
              if (
                index < 0 ||
                !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              )
                return;
              event.preventDefault();
              const next =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? buttons.length - 1
                    : (index +
                        (event.key === "ArrowRight" ? 1 : -1) +
                        buttons.length) %
                      buttons.length;
              buttons[next].focus();
              changeTab(tabs[next][0]);
            }}
          >
            {tabs.map(([id, label]) => (
              <button
                key={id}
                id={"history-tab-" + id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                aria-controls="history-panel"
                tabIndex={tab === id ? 0 : -1}
                className={tab === id ? styles.selectedTab : ""}
                onClick={() => changeTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <section
            id="history-panel"
            role="tabpanel"
            aria-labelledby={"history-tab-" + tab}
          >
            {tab === "learning" ? (
              <PurchasedContents />
            ) : tab === "analysis" && demo ? (
              <>
                <p className="warning">
                  시연용 기록 및 예시 운동 분석 데이터가 표시됩니다.
                </p>
                <HistoryRecords
                  records={records}
                  onBrowse={() => go("library")}
                />
              </>
            ) : (
              <AnalysisHistorySection
                key={member.memberId}
                memberId={member.memberId}
                tab={tab}
              />
            )}
          </section>
        </>
      )}
    </main>
  );
}
