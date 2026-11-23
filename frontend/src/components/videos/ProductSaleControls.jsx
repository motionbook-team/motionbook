import { useEffect, useRef, useState } from "react";
import {
  createProductSaleManager,
  productSaleAction,
} from "../../services/productSales.js";
import styles from "./VideoManagePanel.module.css";

const labels = {
  UNREGISTERED: "상품 없음",
  ACTIVE: "판매 중",
  STOPPED: "판매 중지",
};
const noop = () => {};

export function ProductSaleStatus({
  video,
  state,
  disabled,
  onReload,
  onChange,
}) {
  const action = productSaleAction(video, state.product);
  const blocked = disabled || state.loading || state.busy;
  return (
    <section aria-label={`${video.title} 상품 판매 관리`}>
      <p className={styles.videoMeta}>
        상품 판매 상태 ·{" "}
        {state.loading
          ? "조회 중…"
          : labels[state.product?.status] || "확인 필요"}
      </p>
      {state.error && (
        <p role="alert" className={styles.inputError}>
          {state.error}
        </p>
      )}
      {state.notice && <p role="status">{state.notice}</p>}
      {action?.disabled && (
        <p className={styles.videoMeta}>
          공개·READY·유료 영상만 판매 등록·재개할 수 있습니다.
        </p>
      )}
      <div className={styles.videoActions}>
        {action && (
          <button
            type="button"
            disabled={blocked || action.disabled}
            onClick={onChange}
          >
            {state.busy ? "상품 처리 중…" : action.label}
          </button>
        )}
        <button type="button" disabled={blocked} onClick={onReload}>
          판매 상태 다시 조회
        </button>
      </div>
    </section>
  );
}

export default function ProductSaleControls({
  video,
  disabled = false,
  onBusyChange = noop,
}) {
  const [state, setState] = useState({
    referenceId: video.referenceId,
    loading: true,
    product: null,
  });
  const manager = useRef(null);
  useEffect(() => {
    const current = createProductSaleManager(
      video.referenceId,
      setState,
      onBusyChange,
    );
    manager.current = current;
    void current.load();
    return () => {
      current.dispose();
      if (manager.current === current) manager.current = null;
    };
  }, [video.referenceId, onBusyChange]);
  const currentState =
    state.referenceId === video.referenceId
      ? state
      : { loading: true, product: null };
  return (
    <ProductSaleStatus
      video={video}
      state={currentState}
      disabled={disabled}
      onReload={() => {
        if (!disabled) void manager.current?.load();
      }}
      onChange={() => {
        if (!disabled) void manager.current?.change(video);
      }}
    />
  );
}
