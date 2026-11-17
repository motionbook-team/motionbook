import { useEffect, useState } from "react";
import { Link } from "react-router";
import { commerceApi } from "../services/commerce.js";
import "./Commerce.css";

export default function MyLearningPage() {
  const [purchases, setPurchases] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    commerceApi
      .purchases()
      .then((rows) => {
        if (alive) setPurchases(rows);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <main className="shell commerce-page">
      <h1>내 학습실</h1>
      <p className="commerce-muted">
        구매한 영상은 시청과 AI 자세 비교를 함께 이용할 수 있습니다.
      </p>
      {error && (
        <p role="alert" className="commerce-error">
          {error}
        </p>
      )}
      <div className="commerce-grid">
        {purchases
          .filter((p) => p.status !== "REFUNDED")
          .map((p) => (
            <article key={p.purchaseId} className="commerce-product">
              <h3>
                {p.productType === "PACKAGE"
                  ? "운동 영상 패키지"
                  : "개별 운동 영상"}
              </h3>
              <div className="commerce-muted">
                {p.status === "DEMO_GRANTED" ? "테스트 구매" : "구매 완료"} ·
                영상 {p.referenceIds.length}개
              </div>
              <div className="commerce-price">
                {p.amountKrw.toLocaleString("ko-KR")}원
              </div>
              <Link
                to={
                  p.productType === "PACKAGE"
                    ? "/packages/" + p.productId
                    : "/videos/" + p.productId
                }
              >
                {p.productType === "PACKAGE"
                  ? "패키지 강의 보기"
                  : "영상 시청 · 자세 비교"}
              </Link>
            </article>
          ))}
      </div>
      {!error && purchases.length === 0 && (
        <p>
          구매한 영상이 없습니다. <Link to="/packages">패키지 둘러보기</Link>
        </p>
      )}
    </main>
  );
}
