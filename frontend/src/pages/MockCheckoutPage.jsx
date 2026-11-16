import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { useAuth } from "../context/authContext.js";
import { exercises, formatPrice } from "../data/demoData.js";
import { referenceApi } from "../services/references.js";
import styles from "./MockCheckoutPage.module.css";

const demoVideo = {
  title: "측면 스쿼트 자세 가이드",
  exerciseId: "SQUAT",
  priceKrw: 12000,
};

function isPurchasable(video) {
  return (
    typeof video?.title === "string" &&
    video.title.trim() &&
    Number.isSafeInteger(video.priceKrw) &&
    video.priceKrw > 0
  );
}

export function MockCheckoutCard({
  phase,
  video,
  source,
  returnTo = "/library",
  onPay,
  onRetry,
}) {
  const exercise = exercises.find(({ code }) => code === video?.exerciseId);
  const showContent = ["confirm", "success"].includes(phase);
  const titles = {
    loading: "구매 정보를 확인하고 있습니다",
    guest: "로그인이 필요합니다",
    missing: "기준 영상이 선택되지 않았습니다",
    unavailable: "구매할 영상 정보를 확인할 수 없습니다",
    confirm: "구매 확인",
    success: "시연 결제 성공",
    failed: "시연 결제 실패",
  };

  return (
    <main className="shell inner-page">
      <section className={styles.card} aria-labelledby="checkout-title">
        <h1 id="checkout-title">{titles[phase]}</h1>
        <p className="warning">
          시연용 결제입니다. 실제 결제나 영상 이용 권한은 발생하지 않습니다.
        </p>
        <div role="status" aria-atomic="true">
          {phase === "guest" && (
            <p>로그인하면 결제 화면을 시연할 수 있습니다.</p>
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
        {showContent && (
          <>
            <dl className={styles.details}>
              <div>
                <dt>영상</dt>
                <dd>{video.title}</dd>
              </div>
              <div>
                <dt>운동</dt>
                <dd>{exercise?.name ?? video.exerciseId ?? "미지정"}</dd>
              </div>
              <div>
                <dt>영상 정보 출처</dt>
                <dd>
                  {source === "reference" ? "기준 영상 조회" : "시연용 샘플"}
                </dd>
              </div>
              <div className={styles.amount}>
                <dt>{phase === "success" ? "시연 결제 금액" : "결제 금액"}</dt>
                <dd>{formatPrice(video.priceKrw)}</dd>
              </div>
            </dl>
            {phase === "confirm" && (
              <p>선택한 전문가 운동 영상 한 건의 구매를 시연합니다.</p>
            )}
          </>
        )}
        <div className={styles.actions}>
          {phase === "guest" && (
            <Link className="button dark" to="/login">
              로그인
            </Link>
          )}
          {phase === "confirm" && (
            <button type="button" className="button dark" onClick={onPay}>
              결제하기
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

function CheckoutSession({ referenceId, demo, returnTo }) {
  const [lookup, setLookup] = useState(null);
  const [phase, setPhase] = useState("confirm");
  const [failOnce, setFailOnce] = useState(demo === "failed");

  useEffect(() => {
    if (!referenceId) return;
    const abort = new AbortController();
    referenceApi
      .get(referenceId, { signal: abort.signal })
      .then((video) => {
        if (!abort.signal.aborted) setLookup({ video });
      })
      .catch(() => {
        if (!abort.signal.aborted) setLookup({ video: null });
      });
    return () => abort.abort();
  }, [referenceId]);

  if (!referenceId && !demo) return <MockCheckoutCard phase="missing" />;
  if (referenceId && !lookup)
    return <MockCheckoutCard phase="loading" returnTo={returnTo} />;
  const video = referenceId ? lookup.video : demoVideo;
  if (!isPurchasable(video))
    return <MockCheckoutCard phase="unavailable" returnTo={returnTo} />;

  function pay() {
    setPhase(failOnce ? "failed" : "success");
    setFailOnce(false);
  }

  return (
    <MockCheckoutCard
      phase={phase}
      video={video}
      source={referenceId ? "reference" : "demo"}
      returnTo={returnTo}
      onPay={pay}
      onRetry={() => setPhase("confirm")}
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

  if (loading) return <MockCheckoutCard phase="loading" returnTo={returnTo} />;
  if (!member) return <MockCheckoutCard phase="guest" returnTo={returnTo} />;
  return (
    <CheckoutSession
      key={JSON.stringify([member.memberId, referenceId, demo])}
      referenceId={referenceId}
      demo={demo}
      returnTo={returnTo}
    />
  );
}
