import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import { useAuth } from "../context/authContext.js";
import {
  kakaoPaymentApi,
  paymentStatusLabels,
} from "../services/kakaoPayments.js";

const recoveryMessages = {
  INITIAL_APPROVAL_AVAILABLE: "결제 인증 후 최초 승인을 진행할 수 있습니다.",
  STOPPED:
    "구매 확정 전 결제 중단이 확인되었습니다. 이 주문으로 구매·이용권이 생성되지 않았습니다.",
  REFUND_PENDING:
    "구매 확정 후 환불 결과를 확인하고 있습니다. 환불 확정 여부와 콘텐츠 이용 가능 여부는 구매 내역에서 확인해 주세요.",
  REFUNDED: "기존 구매의 환불이 확정되어 해당 구매의 이용권이 회수되었습니다.",
  COMPENSATION_PENDING:
    "판매 조건 변경으로 구매를 확정하지 못했습니다. 승인된 결제의 보상 취소 결과를 확인하고 있습니다.",
  COMPENSATED:
    "판매 조건 변경에 따른 보상 취소가 완료되었습니다. 이 주문으로 구매·이용권이 생성되지 않았습니다.",
  CANCELLATION_PENDING:
    "외부 거래의 취소 결과를 확인하고 있습니다. 취소 목적을 확인할 수 없어 구매 환불로 단정하지 않습니다.",
  CANCELLATION_COMPLETE:
    "외부 거래 취소가 확인되었습니다. 구매 상태는 구매 내역에서 확인해 주세요.",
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
  const actionLock = useRef(false);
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
    const request = kakaoPaymentApi.get(orderId).then(async (current) => {
      if (!alive) return current;
      if (
        result === "success" &&
        token &&
        state &&
        current.status === "READY" &&
        current.recoveryReason === "INITIAL_APPROVAL_AVAILABLE"
      ) {
        return kakaoPaymentApi.approve(orderId, state, token, true);
      }
      if (["fail", "cancel"].includes(result) && state)
        return kakaoPaymentApi.abandon(orderId, state);
      return current;
    });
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
    if (actionLock.current) return;
    actionLock.current = true;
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
      actionLock.current = false;
      setBusy(false);
    }
  }
  const statusText = order
    ? ([
        "REFUNDED",
        "REFUND_PENDING",
        "COMPENSATED",
        "COMPENSATION_PENDING",
        "STOPPED",
        "STOP_REQUESTED",
        "CANCELLATION_PENDING",
        "CANCELLATION_COMPLETE",
      ].includes(order.recoveryReason)
        ? recoveryMessages[order.recoveryReason]
        : paymentStatusLabels[order.status]) || "결제 상태 확인 필요"
    : "주문을 확인하고 있습니다.";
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
          <p role="status">{statusText}</p>
          {order && (
            <p>주문 금액: {order.amountKrw.toLocaleString("ko-KR")}원</p>
          )}
          {order?.status === "COMPLETED" && (
            <p>구매 내역에서 콘텐츠를 이용할 수 있습니다.</p>
          )}
          {order &&
            recoveryMessages[order.recoveryReason] &&
            recoveryMessages[order.recoveryReason] !== statusText && (
              <p>{recoveryMessages[order.recoveryReason]}</p>
            )}
          {order?.status === "RECOVERY_REQUIRED" &&
            [
              "RETRY_AVAILABLE",
              "EXPIRED",
              "ATTEMPTS_EXHAUSTED",
              "UNCERTAIN",
              "UNCERTAIN_EXPIRED",
            ].includes(order.recoveryReason) && (
              <p>pg_token 유실·만료 시에도 새 주문을 만들지 마세요.</p>
            )}
          {order?.status === "RECOVERY_REQUIRED" && (
            <p>
              해결되지 않으면 주문 번호로 운영자에게 문의해 주세요. 토큰이나
              인증 키는 전달하지 마세요.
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
            !order.purchaseId &&
            !["COMPLETED", "CANCELED", "FAILED"].includes(order.status) &&
            ![
              "COMPENSATION_PENDING",
              "CANCELLATION_PENDING",
              "STOP_REQUESTED",
            ].includes(order.recoveryReason) &&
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
