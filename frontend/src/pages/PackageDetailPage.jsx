import usePaymentConfig from "../services/usePaymentConfig.js";
import { refreshPurchaseConflict } from "../services/purchaseAvailability.js";
import { useEffect, useState } from "react";
import KakaoPayButton from "../components/videos/KakaoPayButton.jsx";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router";
import { useAuth } from "../context/authContext.js";
import useLoginReturn from "../components/useLoginReturn.js";
import { commerceApi } from "../services/commerce.js";
import ContentVideoPlayer from "../components/videos/ContentVideoPlayer.jsx";
import ExpertPhoto from "../components/experts/ExpertPhoto.jsx";
import { expertProfileApi } from "../services/expertProfiles.js";
import { getMockExpertPresentation } from "../data/mockExpertPresentation.js";
import "./ReferenceDetailPage.css";
import "./Commerce.css";

const directionNames = {
  FRONT: "정면",
  SIDE: "측면",
  BACK: "후면",
  DIAGONAL: "대각선",
};

export default function PackageDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const selectedVideoId =
    location.state?.selectedVideoId || searchParams.get("videoId");
  const paymentConfig = usePaymentConfig();
  const navigate = useNavigate();
  const { member } = useAuth();
  const login = useLoginReturn();
  const [item, setItem] = useState(null);
  const [expertProfile, setExpertProfile] = useState(null);
  const [expertProfileStatus, setExpertProfileStatus] = useState("loading");
  const [purchases, setPurchases] = useState([]);
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      commerceApi.package(id),
      member ? commerceApi.purchases() : Promise.resolve([]),
    ])
      .then(([content, owned]) => {
        if (!active) return;
        setItem(content);
        setPurchases(owned);
        const requestedIndex = content.videos.findIndex(
          (video) => video.referenceId === selectedVideoId,
        );
        setSelected(requestedIndex >= 0 ? requestedIndex : 0);
        setExpertProfile(null);
        setExpertProfileStatus("loading");
        expertProfileApi
          .detail(content.expertId)
          .then((profile) => {
            if (!active) return;
            setExpertProfile(profile);
            setExpertProfileStatus("ready");
          })
          .catch((profileError) => {
            if (!active) return;
            setExpertProfile(null);
            setExpertProfileStatus(
              profileError.status === 404 ? "unpublished" : "error",
            );
          });
      })
      .catch((failure) => {
        if (!active) return;
        if (failure.status === 401) login({ expired: true });
        else setError(failure.message);
      });
    return () => {
      active = false;
    };
  }, [id, member, login, selectedVideoId]);

  const owned = purchases.some(
    (purchase) =>
      purchase.productType === "PACKAGE" &&
      purchase.productId === id &&
      purchase.status !== "REFUNDED",
  );
  const free = item?.priceKrw === 0 && item?.publicationStatus === "PUBLISHED";
  const canWatch =
    free ||
    owned ||
    member?.role === "ADMIN" ||
    Boolean(member?.memberId && member.memberId === item?.expertId);
  const current = item?.videos[selected];
  const streamUrl =
    canWatch && current
      ? "/api/packages/" +
        encodeURIComponent(id) +
        "/videos/" +
        encodeURIComponent(current.referenceId) +
        "/stream"
      : null;

  async function buy() {
    if (!member) {
      login();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await commerceApi.purchasePackage(id);
      setPurchases(await commerceApi.purchases());
      setNotice(
        "테스트 구매가 완료되었습니다. 포함 영상을 시청할 수 있습니다.",
      );
    } catch (failure) {
      if (failure.status === 401) {
        login({ expired: true });
      } else if (failure.status === 409) {
        setItem((previous) => ({ ...previous, purchasable: false }));
        const refreshed = await refreshPurchaseConflict(failure, () =>
          Promise.all([commerceApi.package(id), commerceApi.purchases()]),
        );
        if (refreshed.data) {
          setItem(refreshed.data[0]);
          setPurchases(refreshed.data[1]);
        }
        setError(refreshed.message);
      } else setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  if (!item && !error) {
    return (
      <main className="shell inner-page motion-detail" role="status">
        패키지를 불러오는 중입니다.
      </main>
    );
  }
  if (error && !item) {
    return (
      <main className="shell inner-page motion-detail">
        <p role="alert" className="motion-error">
          {error}
        </p>
        <Link to="/library">라이브러리로 돌아가기</Link>
      </main>
    );
  }

  return (
    <main className="shell inner-page motion-detail">
      <nav className="motion-breadcrumb" aria-label="Breadcrumb">
        <Link to="/library" className="motion-breadcrumb-link">
          LIBRARY
        </Link>
        <span className="motion-breadcrumb-divider" aria-hidden="true">
          /
        </span>
        <span className="motion-breadcrumb-current" aria-current="page">
          VIDEO DETAIL
        </span>
      </nav>
      <div className="motion-layout">
        <section className="motion-main">
          <ContentVideoPlayer
            src={streamUrl}
            videoKey={current?.referenceId}
            title={current?.title || item.title}
            lockedMessage={
              item.publicationStatus === "PUBLISHED"
                ? "패키지 구매 후 전체 영상을 시청할 수 있습니다."
                : "준비 중인 콘텐츠입니다."
            }
          />
          <h1>{item.title}</h1>
          <div className="motion-meta">
            <span>패키지 콘텐츠 · 영상 {item.videos.length}개</span>
          </div>
          <div className="motion-actions">
            <span>포함 영상 {item.videos.length}개</span>
            <span>·</span>
            <span>
              {current ? `${selected + 1}강 ${current.title}` : "영상 준비 중"}
            </span>
          </div>
          <section className="motion-section">
            <h2>
              포함 영상 <small>{item.videos.length}</small>
            </h2>
            <div className="motion-lesson-list" aria-label="패키지 영상 목록">
              {item.videos.map((video, index) => (
                <button
                  key={video.referenceId}
                  type="button"
                  disabled={!canWatch || video.processingStatus !== "READY"}
                  className={index === selected ? "motion-lesson-active" : ""}
                  aria-pressed={index === selected}
                  onClick={() => setSelected(index)}
                >
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <strong>{video.title}</strong>
                  <small>
                    {video.processingStatus === "READY"
                      ? "시청 가능"
                      : "준비 중"}
                  </small>
                </button>
              ))}
            </div>
            <div className="motion-lesson-navigation">
              <button
                type="button"
                disabled={!canWatch || selected === 0}
                onClick={() => setSelected((value) => value - 1)}
              >
                이전 영상
              </button>
              <button
                type="button"
                disabled={
                  !canWatch ||
                  selected >= item.videos.length - 1 ||
                  item.videos[selected + 1]?.processingStatus !== "READY"
                }
                onClick={() => setSelected((value) => value + 1)}
              >
                다음 영상
              </button>
            </div>
          </section>
          {item.description && (
            <section className="motion-section">
              <h2>영상 소개</h2>
              <p>{item.description}</p>
            </section>
          )}
          {error && (
            <p role="alert" className="motion-error">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="commerce-success">
              {notice}
            </p>
          )}
        </section>
        <aside className="motion-side">
          <section className="motion-side-card motion-expert-summary">
            {expertProfileStatus === "ready" && expertProfile ? (
              <Link
                className="motion-expert-summary-link"
                to={"/experts/" + expertProfile.expertId}
                aria-label={expertProfile.displayName + " 전문가 프로필 보기"}
              >
                <span className="motion-expert-summary-avatar">
                  <ExpertPhoto
                    name={expertProfile.displayName}
                    url={
                      expertProfile.profileImageUrl ||
                      getMockExpertPresentation(expertProfile)?.profileImage
                    }
                  />
                </span>
                <span className="motion-expert-summary-copy">
                  <span className="motion-expert-summary-label">
                    이 패키지의 전문가
                  </span>
                  <strong>{expertProfile.displayName}</strong>
                  <span className="motion-expert-summary-specialty">
                    {expertProfile.specialties?.slice(0, 2).join(" · ") ||
                      expertProfile.bio ||
                      "전문가 프로필 보기"}
                  </span>
                </span>
                <span
                  className="motion-expert-summary-arrow"
                  aria-hidden="true"
                >
                  ↗
                </span>
              </Link>
            ) : (
              <div
                className="motion-expert-summary-empty"
                role={expertProfileStatus === "loading" ? "status" : undefined}
              >
                <span className="motion-expert-summary-mark" aria-hidden="true">
                  전
                </span>
                <span className="motion-expert-summary-empty-copy">
                  <strong>
                    {expertProfileStatus === "loading"
                      ? "전문가 정보 확인 중"
                      : expertProfileStatus === "unpublished"
                        ? "전문가 프로필 미공개"
                        : "전문가 정보를 불러오지 못했습니다"}
                  </strong>
                  <small>
                    {expertProfileStatus === "loading"
                      ? "잠시만 기다려 주세요."
                      : expertProfileStatus === "unpublished"
                        ? "공개된 프로필이 등록되면 표시됩니다."
                        : "잠시 후 다시 확인해 주세요."}
                  </small>
                </span>
              </div>
            )}
          </section>
          <section className="motion-side-card">
            <div className="motion-purchase">
              <strong>
                {item.priceKrw === 0
                  ? "무료"
                  : item.priceKrw.toLocaleString("ko-KR") + "원"}
              </strong>
              <span>{canWatch ? "바로 이용 가능" : "유료 콘텐츠"}</span>
            </div>
            <p>
              전문가 영상 시청과 해당 영상을 기준으로 한 AI 비교 분석
              이용권입니다.
            </p>
            <button
              className="motion-cta"
              type="button"
              disabled={
                !canWatch || !current || current.processingStatus !== "READY"
              }
              onClick={() =>
                navigate(
                  "/compare?" +
                    new URLSearchParams({
                      referenceId: current.referenceId,
                    }).toString(),
                  {
                    state: {
                      returnTo: "/packages/" + id,
                      selectedVideoId: current.referenceId,
                    },
                  },
                )
              }
            >
              이 영상과 내 동작 비교하기 ↗
            </button>
            {!canWatch && item.purchasable === true && (
              <>
                {paymentConfig.loading && (
                  <p role="status">결제 설정을 확인하고 있습니다.</p>
                )}
                {paymentConfig.error && (
                  <p role="alert">
                    {paymentConfig.error}{" "}
                    <button type="button" onClick={paymentConfig.retry}>
                      결제 설정 다시 조회
                    </button>
                  </p>
                )}
                {paymentConfig.data?.enabled === true && (
                  <KakaoPayButton
                    packageId={id}
                    paymentConfig={paymentConfig.data}
                  />
                )}
                {paymentConfig.data &&
                  !paymentConfig.data.enabled &&
                  !paymentConfig.data.virtualPurchaseEnabled && (
                    <p>현재 신규 유료 구매를 사용할 수 없습니다.</p>
                  )}
              </>
            )}
            {!canWatch &&
              item.publicationStatus === "PUBLISHED" &&
              paymentConfig.data?.enabled === false &&
              paymentConfig.data?.virtualPurchaseEnabled === true && (
                <button
                  className="motion-cta"
                  type="button"
                  disabled={busy || item.purchasable !== true}
                  onClick={buy}
                >
                  {busy
                    ? "처리 중..."
                    : item.purchasable !== true
                      ? "현재 구매 불가"
                      : member
                        ? "테스트 구매 (결제 연동 전)"
                        : "로그인 후 구매"}
                </button>
              )}
            {!canWatch && item.purchasable !== true && (
              <p>
                현재 구매할 수 없는 패키지입니다. 기존 구매 이용권은 유지됩니다.
              </p>
            )}
            {!free && (
              <p className="motion-hint">
                실제 결제·이용 권한 검증 연결 전에는 유료 콘텐츠를 열지
                않습니다.
              </p>
            )}
          </section>
          <section className="motion-side-card">
            <h2>운동 정보</h2>
            <dl>
              <div>
                <dt>콘텐츠 유형</dt>
                <dd>패키지</dd>
              </div>
              <div>
                <dt>포함 영상</dt>
                <dd>{item.videos.length}개</dd>
              </div>
              {current?.filmingDirection && (
                <div>
                  <dt>촬영 방향</dt>
                  <dd>
                    {directionNames[current.filmingDirection] ||
                      current.filmingDirection}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        </aside>
      </div>
    </main>
  );
}
