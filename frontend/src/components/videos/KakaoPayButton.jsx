import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "../../context/authContext.js";
import useLoginReturn from "../useLoginReturn.js";
import { purchaseApi } from "../../services/purchases.js";
import { kakaoPaymentApi } from "../../services/kakaoPayments.js";

export default function KakaoPayButton({
  referenceId,
  packageId,
  paymentConfig,
}) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const { member } = useAuth();
  const login = useLoginReturn();
  const navigate = useNavigate();
  useEffect(() => {
    if (paymentConfig !== undefined) return;
    let alive = true;
    kakaoPaymentApi
      .config()
      .then((data) => {
        if (alive) setEnabled(data.enabled === true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [paymentConfig]);
  if (
    !(paymentConfig === undefined ? enabled : paymentConfig?.enabled === true)
  )
    return null;
  async function pay() {
    if (!member) {
      login();
      return;
    }
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const productId =
        packageId || (await purchaseApi.product(referenceId)).productId;
      const order = await kakaoPaymentApi.ready(
        productId,
        packageId ? "PACKAGE" : "SINGLE",
      );
      if (order.status === "READY" && order.redirectUrl)
        window.location.assign(order.redirectUrl);
      else navigate("/payments/kakaopay/" + order.orderId);
    } catch (failure) {
      if (failure.status === 401) login({ expired: true });
      else setError(failure.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="motion-cta"
        disabled={busy}
        onClick={pay}
      >
        {busy ? "결제 준비 중…" : "카카오페이 테스트 결제"}
      </button>
      <p>
        카카오페이 공식 테스트 환경입니다. 실제 금전 거래는 발생하지 않습니다.
      </p>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
