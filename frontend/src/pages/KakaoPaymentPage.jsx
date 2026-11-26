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
  async function reconcile(abandon = false) {
    setBusy(true);
    setError("");
    try {
      const state = new URLSearchParams(search).get("state");
      setOrder(
        await (abandon
          ? kakaoPaymentApi.abandon(orderId, state)
          : kakaoPaymentApi.reconcile(orderId)),
      );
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
              인증 완료(AUTH_PASSWORD)는 결제 실패가 아닙니다. 승인 전달 여부가
              불확실하여 자동 재승인하지 않습니다. pg_token 유실·만료 시에도 새
              주문을 만들지 마세요. 중단 요청 후에도 외부 종료 확인 전에는 신규
              결제가 제한됩니다. 지연 승인이 확인되면 전액 취소합니다. 상태가
              계속 유지되면 주문 번호와 함께 운영자에게 문의해 카카오페이 거래
              확인을 요청해 주세요. 토큰이나 인증 키는 전달하지 마세요.
            </p>
          )}
          <button
            type="button"
            className="button dark"
            disabled={busy}
            onClick={() => reconcile()}
          >
            결제 상태 확인·복구
          </button>
          {order &&
            !["COMPLETED", "CANCELED", "FAILED"].includes(order.status) &&
            new URLSearchParams(search).get("state") && (
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={() => reconcile(true)}
              >
                결제 중단 확인 요청
              </button>
            )}
          {order && <p>문의용 주문 번호: {orderId}</p>}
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
