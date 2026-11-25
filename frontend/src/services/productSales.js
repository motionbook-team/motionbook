import { commerceApi } from "./commerce.js";

const statuses = new Set(["UNREGISTERED", "ACTIVE", "STOPPED"]);

export function productSaleAction(video, product) {
  if (!product || !statuses.has(product.status)) return null;
  const action = {
    UNREGISTERED: { label: "판매 등록", saleActive: true },
    ACTIVE: { label: "판매 중지", saleActive: false },
    STOPPED: { label: "판매 재개", saleActive: true },
  }[product.status];
  // Match the existing backend's activation conditions. Stopping remains allowed.
  const eligible =
    video.accessMode !== "PACKAGE_ONLY" &&
    !video.hidden &&
    video.processingStatus === "READY" &&
    video.publicationStatus === "PUBLISHED" &&
    Number(video.priceKrw) > 0;
  return { ...action, disabled: action.saleActive && !eligible };
}

export function createProductSaleManager(
  referenceId,
  onState,
  onBusyChange = () => {},
) {
  let active = true;
  let pending = false;
  let sequence = 0;
  let state = {
    referenceId,
    loading: true,
    busy: false,
    product: null,
    error: "",
    notice: "",
  };
  function emit(patch) {
    if (!active) return;
    state = { ...state, ...patch };
    onState(state);
  }
  function validate(product) {
    if (
      product?.referenceId !== referenceId ||
      !statuses.has(product.status) ||
      (product.status !== "UNREGISTERED" && !product.productId)
    ) {
      throw new Error("서버의 상품 상태를 확인할 수 없습니다.");
    }
    return product;
  }
  async function load() {
    if (!active || pending) return;
    const ticket = ++sequence;
    emit({ loading: true, product: null, error: "", notice: "" });
    try {
      const product = validate(
        await commerceApi.productSaleStatus(referenceId),
      );
      if (ticket === sequence) emit({ loading: false, product });
    } catch (error) {
      if (ticket === sequence)
        emit({
          loading: false,
          error:
            "상품 판매 상태 조회 실패: " +
            (error.message || "연결을 확인해 주세요."),
        });
    }
  }
  async function change(video) {
    const action = productSaleAction(video, state.product);
    if (
      !active ||
      pending ||
      state.loading ||
      !action ||
      action.disabled ||
      video.referenceId !== referenceId
    )
      return;
    pending = true;
    ++sequence;
    emit({ busy: true, error: "", notice: "" });
    onBusyChange(true);
    let saved = false;
    try {
      validate(
        await commerceApi.setProductSale(referenceId, action.saleActive),
      );
      saved = true;
      const product = validate(
        await commerceApi.productSaleStatus(referenceId),
      );
      emit({ product, notice: "서버의 최신 상품 판매 상태를 확인했습니다." });
    } catch (error) {
      // A timeout may follow a successful mutation. Require GET before another PUT.
      emit({
        product: null,
        error:
          (saved
            ? "판매 요청은 처리되었지만 최신 상태를 조회하지 못했습니다. "
            : "상품 판매 변경 결과를 확인하지 못했습니다. ") +
          "판매 상태를 다시 조회해 주세요. " +
          (error.message || ""),
      });
    } finally {
      pending = false;
      emit({ busy: false });
      onBusyChange(false);
    }
  }
  return {
    load,
    change,
    dispose() {
      active = false;
      ++sequence;
    },
  };
}
