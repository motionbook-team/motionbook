import { useEffect, useState } from "react";
import { commerceApi } from "../services/commerce.js";
import "./Commerce.css";

const won = (n) => Number(n || 0).toLocaleString("ko-KR") + "원";

export default function SalesPanel() {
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
      .catch((e) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const settled = sales.filter((sale) => sale.status === "PAID");
  const revenue = settled.reduce((sum, sale) => sum + sale.amountKrw, 0);
  const demos = sales.filter((sale) => sale.status === "DEMO_GRANTED");

  return (
    <section className="commerce-panel">
      <h2>판매 내역</h2>
      <div className="commerce-grid">
        <article className="commerce-product">
          <strong>실제 결제 완료</strong>
          <span className="commerce-price">{won(revenue)}</span>
          <small>{settled.length}건</small>
        </article>
        <article className="commerce-product">
          <strong>개발용 테스트 구매</strong>
          <span className="commerce-price">{demos.length}건</span>
          <small>실제 매출에 포함되지 않습니다.</small>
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
                {sale.status === "DEMO_GRANTED"
                  ? "테스트 구매"
                  : sale.status === "PAID"
                    ? "결제 완료"
                    : "환불"}
              </small>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
