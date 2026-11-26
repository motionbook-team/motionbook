import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import { useAuth } from "../context/authContext.js";
import {
  kakaoPaymentApi,
  paymentStatusLabels,
} from "../services/kakaoPayments.js";

export default function KakaoPaymentPage() {
  const { orderId } = useParams();
  const { pathname, search } = useLocation();
  const { member, loading } = useAuth();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!member) return;
    let alive = true;
    const params = new URLSearchParams(search);
    const state = params.get("state");
    const result = params.get("result");
    const token = params.get("pg_token");
    const request =
      result === "success" && token && state
        ? kakaoPaymentApi.approve(orderId, state, token)
        : ["fail", "cancel"].includes(result) && state
          ? kakaoPaymentApi.abandon(orderId, state)
          : kakaoPaymentApi.get(orderId);
    request
      .then((data) => {
        if (alive) setOrder(data);
      })
      .catch((failure) => {
        if (alive) setError(failure.message);
      });
    return () => {
      alive = false;
    };
  }, [orderId, member, search]);
  async function reconcile() {
    setBusy(true);
    setError("");
    try {
      setOrder(await kakaoPaymentApi.reconcile(orderId));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="shell inner-page">
      <h1>카카오페이 테스트 결제</h1>
      <p>실제 금전 거래가 발생하지 않는 테스트 결제입니다.</p>
      {loading ? (
        <p role="status">로그인을 확인하고 있습니다.</p>
      ) : !member ? (
        <Link to="/login" state={{ from: pathname + search }}>
          로그인 후 결제 확인
        </Link>
      ) : (
        <>
          <p role="status">
            {order
              ? paymentStatusLabels[order.status] || "결제 상태 확인 필요"
              : "주문을 확인하고 있습니다."}
          </p>
          {order && (
            <p>주문 금액: {order.amountKrw.toLocaleString("ko-KR")}원</p>
          )}
          {order?.status === "COMPLETED" && (
            <p>구매 내역에서 콘텐츠를 이용할 수 있습니다.</p>
          )}
          {order?.status === "RECOVERY_REQUIRED" && (
            <p>
              추가 결제를 진행하지 말고 약 1분 후 상태 확인·복구를 눌러 주세요.
            </p>
          )}
          <button
            type="button"
            className="button dark"
            disabled={busy}
            onClick={reconcile}
          >
            결제 상태 확인·복구
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <p>
        <Link to="/history?tab=learning">구매 내역으로 이동</Link>
      </p>
      <Link to="/library">라이브러리로 돌아가기</Link>
    </main>
  );
}
