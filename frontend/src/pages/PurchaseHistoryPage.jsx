import { Link, useSearchParams } from "react-router";
import { useAuth } from "../context/authContext.js";
import { formatAnalysisDate } from "../data/analysisReport.js";
import { exercises, formatPrice } from "../data/demoData.js";
import { purchaseHistoryMock } from "../data/purchaseHistoryMock.js";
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

export default function PurchaseHistoryPage() {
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
      ) : (
        <>
          <p className="warning">
            시연용 구매 내역입니다. 실제 회원의 구매 기록은 연결 전입니다.
          </p>
          <PurchaseRecords records={records} />
        </>
      )}
    </main>
  );
}
