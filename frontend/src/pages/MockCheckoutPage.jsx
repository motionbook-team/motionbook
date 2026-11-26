import { refreshPurchaseConflict } from "../services/purchaseAvailability.js";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import { useAuth } from "../context/authContext.js";
import { exercises, formatPrice } from "../data/demoData.js";
import { purchaseApi } from "../services/purchases.js";
import styles from "./MockCheckoutPage.module.css";
import { memberReturnPath } from "./memberNavigation.js";

const demoVideo = {
  title: "측면 스쿼트 자세 가이드",
  exerciseId: "SQUAT",
  priceKrw: 12000,
};

export function MockCheckoutCard({
  phase,
  video,
  source,
  returnTo = "/library",
  onPay,
  onRetry,
  onLogin,
  live = false,
  busy = false,
  error,
}) {
  const { pathname, search } = useLocation();
  const exercise = exercises.find(({ code }) => code === video?.exerciseId);
  const showContent = ["confirm", "success"].includes(phase);
  const titles = {
    loading: "구매 정보를 확인하고 있습니다",
    guest: "로그인이 필요합니다",
    missing: "기준 영상이 선택되지 않았습니다",
    unavailable: "구매할 영상 정보를 확인할 수 없습니다",
    confirm: "구매 확인",
    success: live ? "가상 구매 완료" : "시연 결제 성공",
    failed: "시연 결제 실패",
  };

  return (
    <main className="shell inner-page">
      <section className={styles.card} aria-labelledby="checkout-title">
        <h1 id="checkout-title">{titles[phase]}</h1>
        <p className="warning">
          {live
            ? "서버에 저장되는 가상결제입니다. 실제 금전 거래는 발생하지 않습니다."
            : "시연용 결제입니다. 실제 결제나 영상 이용 권한은 발생하지 않습니다."}
        </p>
        <div role="status" aria-atomic="true">
          {phase === "guest" && (
            <p>
              {live
                ? "로그인 후 구매할 수 있습니다."
                : "로그인하면 결제 화면을 시연할 수 있습니다."}
            </p>
          )}
          {phase === "missing" && (
            <p>운동 라이브러리에서 영상을 선택해 주세요.</p>
          )}
          {phase === "unavailable" && (
            <p>유료 영상의 제목과 가격을 확인한 뒤 다시 시도해 주세요.</p>
          )}
          {phase === "failed" && (
            <p>
              실패 상황을 확인하기 위한 시연입니다. 다시 시도할 수 있습니다.
            </p>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        {showContent && (
          <>
            <dl className={styles.details}>
              <div>
                <dt>영상</dt>
                <dd>{video.title}</dd>
              </div>
              {!live && (
                <>
                  <div>
                    <dt>운동</dt>
                    <dd>{exercise?.name ?? video.exerciseId ?? "미지정"}</dd>
                  </div>
                  <div>
                    <dt>영상 정보 출처</dt>
                    <dd>
                      {source === "reference"
                        ? "기준 영상 조회"
                        : "시연용 샘플"}
                    </dd>
                  </div>
                </>
              )}
              <div className={styles.amount}>
                <dt>
                  {phase === "success"
                    ? live
                      ? "확정 구매 금액"
                      : "시연 결제 금액"
                    : "결제 금액"}
                </dt>
                <dd>{formatPrice(video.priceKrw)}</dd>
              </div>
            </dl>
            {phase === "confirm" && !live && (
              <p>선택한 전문가 운동 영상 한 건의 구매를 시연합니다.</p>
            )}
          </>
        )}
        <div className={styles.actions}>
          {phase === "guest" && (
            <Link
              className="button dark"
              to="/login"
              state={{ from: memberReturnPath(pathname + search) }}
              onClick={onLogin}
            >
              로그인
            </Link>
          )}
          {phase === "confirm" && (
            <button
              type="button"
              className="button dark"
              onClick={onPay}
              disabled={busy}
            >
              {busy ? "구매 처리 중…" : "결제하기"}
            </button>
          )}
          {phase === "failed" && (
            <button type="button" className="button dark" onClick={onRetry}>
              다시 시도
            </button>
          )}
          <Link className="button light" to={returnTo}>
            {returnTo === "/library" ? "운동 둘러보기" : "영상 상세로 돌아가기"}
          </Link>
        </div>
      </section>
    </main>
  );
}

function CheckoutSession({ demo, returnTo }) {
  const [phase, setPhase] = useState("confirm");
  const [failOnce, setFailOnce] = useState(demo === "failed");

  function pay() {
    setPhase(failOnce ? "failed" : "success");
    setFailOnce(false);
  }

  return (
    <MockCheckoutCard
      phase={phase}
      video={demoVideo}
      returnTo={returnTo}
      onPay={pay}
      onRetry={() => setPhase("confirm")}
    />
  );
}
function LiveCheckout({ referenceId, returnTo }) {
  const { expire } = useAuth();
  const [lookup, setLookup] = useState(null);
  const [purchase, setPurchase] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    const abort = new AbortController();
    purchaseApi.product(referenceId, { signal: abort.signal }).then(
      (product) => {
        if (!abort.signal.aborted) setLookup({ product });
      },
      (failure) => {
        if (!abort.signal.aborted) setLookup({ failure });
      },
    );
    return () => abort.abort();
  }, [referenceId]);

  if (!lookup)
    return <MockCheckoutCard live phase="loading" returnTo={returnTo} />;
  if (lookup.failure || error?.status === 409) {
    const status = lookup.failure?.status;
    const message =
      error?.status === 409
        ? error.message
        : status === 404
          ? "현재 구매할 수 있는 상품이 없습니다."
          : status === 409
            ? "상품 설정에 문제가 있습니다. 관리자에게 문의해 주세요."
            : "상품 정보를 불러오지 못했습니다. 다시 접속해 주세요.";
    return (
      <MockCheckoutCard
        live
        phase="unavailable"
        error={message}
        returnTo={returnTo}
      />
    );
  }

  async function pay() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      setPurchase(await purchaseApi.buy(lookup.product.productId));
    } catch (failure) {
      if (failure.status === 409) {
        const refreshed = await refreshPurchaseConflict(failure, () =>
          purchaseApi.product(referenceId),
        );
        setLookup(
          refreshed.data
            ? { product: refreshed.data }
            : { failure: { status: 404 } },
        );
        setError({ status: 409, message: refreshed.message });
      } else setError(failure);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const video = purchase
    ? { title: purchase.productName, priceKrw: purchase.amountKrw }
    : { title: lookup.product.productName, priceKrw: lookup.product.priceKrw };
  return (
    <MockCheckoutCard
      live
      phase={error?.status === 401 ? "guest" : purchase ? "success" : "confirm"}
      video={video}
      returnTo={returnTo}
      busy={busy}
      error={
        error?.status === 401
          ? "로그인 세션을 다시 확인해 주세요."
          : error?.message
      }
      onPay={pay}
      onLogin={error?.status === 401 ? expire : undefined}
    />
  );
}
export default function MockCheckoutPage() {
  const { referenceId } = useParams();
  const [params] = useSearchParams();
  const { member, loading } = useAuth();
  const requestedDemo = params.get("demo");
  const demo = ["success", "failed"].includes(requestedDemo)
    ? requestedDemo
    : null;
  const returnTo = referenceId
    ? "/videos/" + encodeURIComponent(referenceId)
    : "/library";

  const live = Boolean(referenceId);
  if (loading)
    return <MockCheckoutCard live={live} phase="loading" returnTo={returnTo} />;
  if (!member)
    return <MockCheckoutCard live={live} phase="guest" returnTo={returnTo} />;
  if (referenceId) {
    return (
      <LiveCheckout
        key={JSON.stringify([member.memberId, referenceId])}
        referenceId={referenceId}
        returnTo={returnTo}
      />
    );
  }
  if (!demo) return <MockCheckoutCard phase="missing" />;
  return <CheckoutSession key={demo} demo={demo} returnTo={returnTo} />;
}
