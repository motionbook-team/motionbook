import usePaymentConfig from "../services/usePaymentConfig.js";
import { useEffect, useState } from "react";
import { commerceApi } from "../services/commerce.js";
import "./Commerce.css";

const won = (n) => Number(n || 0).toLocaleString("ko-KR") + "원";

export default function SalesPanel() {
  const paymentConfig = usePaymentConfig();
  const paymentNotice = paymentConfig.loading
    ? "결제 설정 확인 중"
    : paymentConfig.error
      ? "결제 설정을 확인할 수 없습니다."
      : paymentConfig.data?.enabled
        ? "카카오페이 테스트 결제가 지원됩니다."
        : paymentConfig.data?.virtualPurchaseEnabled
          ? "현재 테스트 구매 방식으로 운영됩니다."
          : "현재 신규 유료 구매가 제한되어 있습니다.";
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    commerceApi
      .sales()
      .then((data) => {
        if (alive) setSales(data);
      })
      .catch((failure) => {
        if (alive) setError(failure.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const completed = sales.filter((sale) => sale.status === "COMPLETED");
  const totalRecordedAmount = completed.reduce(
    (sum, sale) => sum + sale.amountKrw,
    0,
  );
  const refunded = sales.filter((sale) => sale.status === "REFUNDED");

  return (
    <section className="commerce-panel">
      <h2>판매 내역</h2>
      <div className="commerce-grid">
        <article className="commerce-product">
          <strong>완료된 구매 기록</strong>
          <span className="commerce-price">{won(totalRecordedAmount)}</span>
          <small>
            {completed.length}건 · {paymentNotice}
          </small>
        </article>
        <article className="commerce-product">
          <strong>환불 처리 기록</strong>
          <span className="commerce-price">{refunded.length}건</span>
          <small>개발용 구매·환불 데이터입니다.</small>
        </article>
      </div>
      {loading && <p role="status">판매 내역을 불러오는 중입니다.</p>}
      {error && (
        <p role="alert" className="commerce-error">
          {error}
        </p>
      )}
      {!loading && !error && sales.length === 0 && (
        <p className="commerce-muted">아직 판매 내역이 없습니다.</p>
      )}
      <div className="commerce-list">
        {sales.map((sale) => (
          <article key={sale.purchaseId} className="commerce-list-item">
            <div className="commerce-grow">
              <strong>{sale.title}</strong>
              <small>
                {sale.productType === "PACKAGE" ? "패키지" : "개별 영상"} ·{" "}
                {new Date(sale.createdAt).toLocaleDateString("ko-KR")}
              </small>
            </div>
            <div>
              <strong>{won(sale.amountKrw)}</strong>
              <small>
                {sale.status === "COMPLETED" ? "구매 완료" : "환불"}
              </small>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
