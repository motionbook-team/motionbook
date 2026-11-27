import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import { useAuth } from "../context/authContext.js";
import {
  kakaoPaymentApi,
  paymentStatusLabels,
} from "../services/kakaoPayments.js";

const recoveryMessages = {
  RETRY_AVAILABLE:
    "승인 요청이 전송되지 않았음을 확인했습니다. 재시도 버튼이 표시되는 경우에만 기존 주문으로 다시 시도해 주세요.",
  EXPIRED:
    "승인 유효시간이 지났습니다. 재승인하지 않고 상태 확인·복구로 안전한 종료 여부를 확인해 주세요.",
  ATTEMPTS_EXHAUSTED:
    "승인 시도 횟수를 모두 사용했습니다. 재시도 대신 상태 확인·복구를 진행해 주세요.",
  UNCERTAIN:
    "승인 결과가 불확실하여 재승인할 수 없습니다. 추가 결제를 진행하지 말고 상태 확인·복구를 이용해 주세요.",
  UNCERTAIN_EXPIRED:
    "유효시간이 지났지만 이전 승인이 지연 처리될 수 있습니다. 새 결제나 재승인 없이 상태 확인·복구를 이용해 주세요.",
  STOP_REQUESTED:
    "결제 중단 요청이 접수되었습니다. 외부 종료 확인 전까지 신규 결제는 제한되며, 지연 승인이 확인되면 전액 취소합니다.",
  IN_PROGRESS:
    "승인 또는 복구 요청을 처리하고 있습니다. 잠시 후 상태를 확인해 주세요.",
  READY:
    "결제 인증 후 승인할 수 있습니다. 기존 결제창의 복귀 정보를 사용해 주세요.",
};

export default function KakaoPaymentPage() {
  const { orderId } = useParams();
  const { pathname, search } = useLocation();
  const { member, loading } = useAuth();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [paymentEnabled, setPaymentEnabled] = useState(null);
  useEffect(() => {
    let alive = true;
    kakaoPaymentApi
      .config()
      .then((data) => {
        if (alive) setPaymentEnabled(data.enabled === true);
      })
      .catch(() => {
        if (alive) setPaymentEnabled(false);
      });
    return () => {
      alive = false;
    };
  }, []);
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
  async function reconcile(abandon = false, retry = false) {
    setBusy(true);
    setError("");
    try {
      const state = new URLSearchParams(search).get("state");
      const token = new URLSearchParams(search).get("pg_token");
      setOrder(
        await (retry
          ? kakaoPaymentApi.approve(orderId, state, token)
          : abandon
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
          {order && recoveryMessages[order.recoveryReason] && (
            <p>{recoveryMessages[order.recoveryReason]}</p>
          )}
          {order?.status === "RECOVERY_REQUIRED" && (
            <p>
              pg_token 유실·만료 시에도 새 주문을 만들지 마세요. 외부 종료 확인
              전 추가 결제는 제한됩니다. 해결되지 않으면 주문 번호로 운영자에게
              문의해 주세요. 토큰이나 인증 키는 전달하지 마세요.
            </p>
          )}
          {paymentEnabled === false && (
            <p>
              결제 설정이 비활성화되어 승인을 재시도할 수 없습니다. 기존 주문은
              보존됩니다.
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
          {paymentEnabled === true &&
            order?.approvalRetryable &&
            new URLSearchParams(search).get("pg_token") &&
            new URLSearchParams(search).get("state") && (
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={() => reconcile(false, true)}
              >
                미전송 승인 다시 시도
              </button>
            )}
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
