import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useAuth } from "../context/authContext.js";
import { formatAnalysisDate } from "../data/analysisReport.js";
import { exercises, formatPrice } from "../data/demoData.js";
import { purchaseHistoryMock } from "../data/purchaseHistoryMock.js";
import {
  purchaseApi,
  refundReasons,
  refundRequest,
} from "../services/purchases.js";
import styles from "./PurchaseHistoryPage.module.css";

const paymentLabels = {
  completed: "결제 완료",
  failed: "결제 실패",
};

function PurchaseRecords({ records }) {
  if (!records.length) {
    return (
      <section className={styles.notice}>
        <h2>구매 내역이 없습니다.</h2>
        <Link className="button dark" to="/library">
          운동 둘러보기 ↗
        </Link>
      </section>
    );
  }

  return (
    <ul className={styles.records} aria-label="시연용 구매 내역">
      {records.map(({ id, title, exerciseId, amount, attemptedAt, status }) => {
        const exercise = exercises.find(({ code }) => code === exerciseId);
        const date = formatAnalysisDate(attemptedAt);

        return (
          <li key={id} className={styles.record}>
            <div>
              <h2>{title}</h2>
              <div className={styles.meta}>
                <span>{exercise?.name ?? exerciseId}</span>
                {date && (
                  <span>
                    {status === "failed" ? "결제 시도 일시" : "구매 일시"}{" "}
                    <time dateTime={attemptedAt}>{date}</time>
                  </span>
                )}
              </div>
            </div>
            <div className={styles.summary}>
              <span className={styles.status} data-status={status}>
                {paymentLabels[status]}
              </span>
              <span className={styles.amount}>
                {status === "failed" ? "시도 금액" : "결제 금액"}{" "}
                <strong>{formatPrice(amount)}</strong>
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function RefundForm({ onSubmit, onCancel }) {
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    setError("");
    try {
      const body = refundRequest(reason, detail);
      pending.current = true;
      setBusy(true);
      await onSubmit(body);
    } catch (failure) {
      setError(
        failure.status === 401 ? "다시 로그인해 주세요." : failure.message,
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <form className={styles.refund} onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>
          환불 사유
          <select
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          >
            <option value="">선택해 주세요</option>
            {Object.entries(refundReasons).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {reason === "OTHER" && (
          <label>
            상세 사유 (1~500자)
            <textarea
              required
              value={detail}
              onChange={(event) => setDetail(event.target.value)}
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <div className={styles.actions}>
          <button className="button dark" type="submit">
            {busy ? "환불 처리 중…" : "환불 확인"}
          </button>
          <button className="button light" type="button" onClick={onCancel}>
            취소
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export function LivePurchaseRecords({ records, onRefund }) {
  const [selected, setSelected] = useState(null);
  if (!records.length) return <PurchaseRecords records={[]} />;

  return (
    <ul className={styles.records} aria-label="구매 및 환불 내역">
      {records.map((record) => (
        <li key={record.purchaseId} className={styles.liveRecord}>
          <div className={styles.record}>
            <div>
              <h2>{record.productName ?? "상품명 정보 없음"}</h2>
              <div className={styles.meta}>
                <span>
                  구매 일시{" "}
                  <time dateTime={record.purchasedAt}>
                    {formatAnalysisDate(record.purchasedAt)}
                  </time>
                </span>
              </div>
            </div>
            <div className={styles.summary}>
              <span
                className={styles.status}
                data-status={record.status.toLowerCase()}
              >
                {record.status === "REFUNDED" ? "환불 완료" : "구매 완료"}
              </span>
              <span className={styles.amount}>
                구매 금액 <strong>{formatPrice(record.amountKrw)}</strong>
              </span>
            </div>
          </div>
          {record.status === "REFUNDED" && (
            <div className={styles.refundInfo}>
              <p>
                환불 일시{" "}
                <time dateTime={record.refundedAt}>
                  {formatAnalysisDate(record.refundedAt)}
                </time>
              </p>
              <p>
                환불 사유 ·{" "}
                {refundReasons[record.refundReason] ?? record.refundReason}
              </p>
              {record.refundDetail && <p>상세 사유 · {record.refundDetail}</p>}
            </div>
          )}
          {record.status === "COMPLETED" &&
            (selected === record.purchaseId ? (
              <RefundForm
                onCancel={() => setSelected(null)}
                onSubmit={async (body) => {
                  await onRefund(record.purchaseId, body);
                  setSelected(null);
                }}
              />
            ) : (
              <button
                className="button light"
                type="button"
                onClick={() => setSelected(record.purchaseId)}
              >
                환불하기
              </button>
            ))}
        </li>
      ))}
    </ul>
  );
}

function LivePurchaseHistory() {
  const { expire } = useAuth();
  const [records, setRecords] = useState(null);
  const [error, setError] = useState(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const abort = new AbortController();
    purchaseApi.history({ signal: abort.signal }).then(
      (result) => {
        if (abort.signal.aborted) return;
        setRecords(result);
        setError(null);
      },
      (failure) => {
        if (!abort.signal.aborted) setError(failure);
      },
    );
    return () => abort.abort();
  }, [revision]);

  async function refund(purchaseId, body) {
    let updated;
    try {
      updated = await purchaseApi.refund(purchaseId, body);
    } catch (failure) {
      if (failure.status === 401) setError(failure);
      throw failure;
    }
    setRecords((current) =>
      current.map((record) =>
        record.purchaseId === purchaseId ? updated : record,
      ),
    );
    setNotice("가상 구매가 환불되었습니다.");
    setRevision((revision) => revision + 1);
  }

  if (error?.status === 401)
    return (
      <section className={styles.notice}>
        <p role="alert">로그인 세션을 다시 확인해 주세요.</p>
        <Link className="button dark" to="/login" onClick={expire}>
          로그인
        </Link>
      </section>
    );
  return (
    <>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <section className={styles.notice}>
          <p role="alert">구매 내역을 불러오지 못했습니다.</p>
          <button
            className="button light"
            type="button"
            onClick={() => {
              setError(null);
              setRevision((revision) => revision + 1);
            }}
          >
            다시 조회
          </button>
        </section>
      )}
      {!records && !error && (
        <p role="status">구매 내역을 불러오고 있습니다.</p>
      )}
      {records && <LivePurchaseRecords records={records} onRefund={refund} />}
    </>
  );
}
export default function PurchaseHistoryPage({ demo = false }) {
  const { member, loading, error } = useAuth();
  const [params] = useSearchParams();
  const records = params.get("demo") === "empty" ? [] : purchaseHistoryMock;

  return (
    <main className="shell inner-page">
      <h1>구매 내역</h1>
      {loading ? (
        <p className={styles.notice} role="status">
          로그인 상태를 확인하고 있습니다.
        </p>
      ) : !member ? (
        <section className={styles.notice}>
          <h2>로그인이 필요합니다.</h2>
          {error && <p role="alert">{error}</p>}
          <Link className="button dark" to="/login">
            로그인 ↗
          </Link>
        </section>
      ) : demo ? (
        <>
          <p className="warning">
            시연용 구매 내역입니다. 실제 회원의 구매 기록은 연결 전입니다.
          </p>
          <PurchaseRecords records={records} />
        </>
      ) : (
        <LivePurchaseHistory key={member.memberId} />
      )}
    </main>
  );
}
