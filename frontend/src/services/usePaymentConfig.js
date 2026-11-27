import { useCallback, useEffect, useState } from "react";
import { kakaoPaymentApi } from "./kakaoPayments.js";
export default function usePaymentConfig() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ loading: true, data: null, error: "" });
  useEffect(() => {
    let alive = true;
    setState({ loading: true, data: null, error: "" });
    kakaoPaymentApi
      .config()
      .then((data) => {
        if (
          typeof data.enabled !== "boolean" ||
          typeof data.virtualPurchaseEnabled !== "boolean"
        )
          throw new Error("결제 설정 응답을 확인할 수 없습니다.");
        if (alive) setState({ loading: false, data, error: "" });
      })
      .catch((error) => {
        if (alive)
          setState({
            loading: false,
            data: null,
            error: error.message || "결제 설정을 조회하지 못했습니다.",
          });
      });
    return () => {
      alive = false;
    };
  }, [attempt]);
  const retry = useCallback(() => {
    setState({ loading: true, data: null, error: "" });
    setAttempt((value) => value + 1);
  }, []);
  return { ...state, retry };
}
