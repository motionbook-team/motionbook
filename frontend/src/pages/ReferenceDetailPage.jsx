import usePaymentConfig from "../services/usePaymentConfig.js";
import { refreshPurchaseConflict } from "../services/purchaseAvailability.js";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { referenceApi } from "../services/references.js";
import { commerceApi } from "../services/commerce.js";
import { expertProfileApi } from "../services/expertProfiles.js";
import { mockExpertForReference } from "../data/mockExpertAssignments.js";
import { getMockExpertPresentation } from "../data/mockExpertPresentation.js";
import ContentVideoPlayer from "../components/videos/ContentVideoPlayer.jsx";
import ExpertPhoto from "../components/experts/ExpertPhoto.jsx";
import LoginRequiredNotice from "../components/members/LoginRequiredNotice.jsx";
import KakaoPayButton from "../components/videos/KakaoPayButton.jsx";
import { useAuth } from "../context/authContext.js";
import useLoginReturn from "../components/useLoginReturn.js";
import { isUsableCommonReference } from "../services/analysisReport.js";
import "./ReferenceDetailPage.css";

const exerciseNames = { PUSHUP: "푸쉬업", SQUAT: "스쿼트", PLANK: "플랭크" };
const filmingDirectionNames = {
  FRONT: "정면",
  SIDE: "측면",
  DIAGONAL: "대각선",
  BACK: "후면",
};
const blank = {
  reviews: [],
  comments: [],
  likes: 0,
  liked: false,
  averageRating: 0,
  myReview: {},
};

export default function ReferenceDetailPage() {
  const { id } = useParams();
  const paymentConfig = usePaymentConfig();
  const navigate = useNavigate();
  const { member } = useAuth();
  const login = useLoginReturn();
  const [access, setAccess] = useState(null);
  const [productSale, setProductSale] = useState(null);
  const [expertProfile, setExpertProfile] = useState(null);
  const [expertProfileStatus, setExpertProfileStatus] = useState("loading");
  const [purchaseNotice, setPurchaseNotice] = useState("");
  const [video, setVideo] = useState(null);
  const [feedback, setFeedback] = useState(blank);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showVideoLoginNotice, setShowVideoLoginNotice] = useState(false);
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState("");
  const [comment, setComment] = useState("");

  async function reload() {
    const next = await referenceApi.feedback.get(id);
    setFeedback(next);
    setRating(next.myReview?.rating || 5);
    setReview(next.myReview?.body || "");
  }

  useEffect(() => {
    let alive = true;
    Promise.all([
      referenceApi.get(id),
      referenceApi.feedback.get(id),
      commerceApi.accessVideo(id),
    ])
      .then(async ([item, result, rights]) => {
        let sale = null;
        if (member?.memberId === item.expertId) {
          sale = await commerceApi.productSaleStatus(id).catch(() => null);
        }
        if (!alive) return;
        setExpertProfile(null);
        setExpertProfileStatus("loading");
        const assignedExpert = mockExpertForReference(item.referenceId);
        expertProfileApi
          .detail(assignedExpert?.expertId ?? item.expertId)
          .then((profile) => {
            if (!alive) return;
            setExpertProfile(profile);
            setExpertProfileStatus("ready");
          })
          .catch((profileError) => {
            if (!alive) return;
            setExpertProfile(null);
            setExpertProfileStatus(
              profileError.status === 404 ? "unpublished" : "error",
            );
          });
        setProductSale(sale);
        setAccess(rights);
        setVideo(item);
        setFeedback(result);
        setRating(result.myReview?.rating || 5);
        setReview(result.myReview?.body || "");
      })
      .catch((e) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id, member?.memberId]);

  async function act(callback) {
    if (busy) return;
    setBusy(true);
    setActionError("");
    try {
      await callback();
      await reload();
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const squatPrecisionPending =
    video?.exerciseId === "SQUAT" &&
    access?.squatPrecisionProfileReady === false;

  function startPractice() {
    if (squatPrecisionPending) return;
    if (!member) {
      setShowVideoLoginNotice(true);
      return;
    }
    if (!isUsableCommonReference(video, access?.accessible)) return;
    navigate("/compare?referenceId=" + encodeURIComponent(video.referenceId));
  }

  if (loading)
    return (
      <main className="shell inner-page" role="status">
        영상을 불러오는 중입니다.
      </main>
    );
  if (error || !video)
    return (
      <main className="shell inner-page">
        <p role="alert">{error || "영상을 찾을 수 없습니다."}</p>
        <Link to="/library">라이브러리로 돌아가기</Link>
      </main>
    );

  const free = access?.free === true;
  const canView = access?.accessible === true;
  const packageOnly =
    video.accessMode === "PACKAGE_ONLY" ||
    (access?.packageIds?.length > 0 && !access?.individuallyPurchasable);
  const saleLabel = free
    ? "바로 이용 가능"
    : packageOnly
      ? "패키지 전용"
      : access?.individuallyPurchasable
        ? "유료 · 판매 중"
        : productSale?.status === "UNREGISTERED"
          ? "판매 미등록"
          : productSale?.status === "STOPPED"
            ? "판매 중지"
            : "현재 구매 불가 (판매 미등록·중지 또는 판매 조건 미충족)";
  const comparable = isUsableCommonReference(video, canView);
  const seconds = Math.round(video.durationSeconds || 0);
  const duration =
    Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  const details = [
    [
      "운동 종목",
      exerciseNames[video.exerciseId] || video.exerciseId || "미지정",
    ],
    ["난이도", video.difficulty],
    [
      "촬영 방향",
      filmingDirectionNames[video.filmingDirection] || video.filmingDirection,
    ],
    ["영상 길이", duration],
  ].filter(([, value]) => value);

  return (
    <main className="shell inner-page motion-detail">
      <nav className="motion-breadcrumb" aria-label="현재 위치">
        <Link to="/library" className="motion-breadcrumb-link">
          라이브러리
        </Link>
        <svg
          className="motion-breadcrumb-divider"
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
        <span className="motion-breadcrumb-current" aria-current="page">
          영상 상세
        </span>
      </nav>
      <div className="motion-layout">
        <section className="motion-main">
          <ContentVideoPlayer
            src={canView ? referenceApi.publicVideoUrl(id) : null}
            videoKey={id}
            title={video.title}
          />
          <h1 title={video.title}>{video.title}</h1>
          <div className="motion-meta">
            <span>영상 길이 {duration}</span>
          </div>
          <div className="motion-actions">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                act(() => referenceApi.feedback.like(id, !feedback.liked))
              }
            >
              {feedback.liked ? "♥ 좋아요 취소" : "♡ 좋아요"} · {feedback.likes}
            </button>
            <span>
              ★{" "}
              {feedback.reviews.length
                ? feedback.averageRating.toFixed(1)
                : "평가 전"}{" "}
              ({feedback.reviews.length}개 리뷰)
            </span>
          </div>
          {video.description && (
            <section className="motion-section">
              <h2>영상 소개</h2>
              <p>{video.description}</p>
            </section>
          )}
          <div className="motion-info-grid">
            {video.keyPoints && (
              <section className="motion-section">
                <h2>핵심 포인트</h2>
                <p>{video.keyPoints}</p>
              </section>
            )}
            {video.filmingGuide && (
              <section className="motion-section">
                <h2>촬영 가이드</h2>
                <p>{video.filmingGuide}</p>
              </section>
            )}
          </div>
          <section className="motion-section">
            <h2>
              리뷰 및 별점 <small>{feedback.reviews.length}</small>
            </h2>
            <p className="motion-hint">
              현재는 인증 전 개발용 테스트 작성 기능입니다. 실제 구매자 검증은
              추후 연동됩니다.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                act(() =>
                  referenceApi.feedback.review(id, { rating, body: review }),
                );
              }}
            >
              <label>
                내 별점{" "}
                <select
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option value={n} key={n}>
                      {"★".repeat(n)} ({n}점)
                    </option>
                  ))}
                </select>
              </label>
              <textarea
                rows={3}
                maxLength={1500}
                value={review}
                onChange={(e) => setReview(e.target.value)}
                placeholder="운동 영상에 대한 리뷰를 작성해 주세요."
              />
              <button
                className="motion-small-button"
                type="submit"
                disabled={busy}
              >
                {feedback.myReview?.rating ? "리뷰 수정" : "리뷰 등록"}
              </button>
            </form>
            <div className="motion-feedback-list">
              {feedback.reviews.map((item, index) => (
                <article key={index}>
                  <strong>
                    {"★".repeat(item.rating)}
                    {"☆".repeat(5 - item.rating)}
                  </strong>
                  <p>{item.body || "별점 평가"}</p>
                  <small>{String(item.updated_at || "").slice(0, 10)}</small>
                </article>
              ))}
              {!feedback.reviews.length && (
                <p className="motion-empty">아직 작성된 리뷰가 없습니다.</p>
              )}
            </div>
          </section>
          <section className="motion-section">
            <h2>
              댓글 <small>{feedback.comments.length}</small>
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                act(async () => {
                  await referenceApi.feedback.comment(id, comment);
                  setComment("");
                });
              }}
            >
              <textarea
                rows={2}
                required
                maxLength={1000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="댓글을 입력해 주세요."
              />
              <button
                className="motion-small-button"
                type="submit"
                disabled={busy || !comment.trim()}
              >
                댓글 등록
              </button>
            </form>
            <div className="motion-feedback-list">
              {feedback.comments.map((item) => (
                <article key={item.id}>
                  <p>{item.body}</p>
                  <small>{String(item.created_at || "").slice(0, 10)}</small>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      act(() =>
                        referenceApi.feedback.removeComment(id, item.id),
                      )
                    }
                  >
                    삭제(개발용)
                  </button>
                </article>
              ))}
              {!feedback.comments.length && (
                <p className="motion-empty">첫 댓글을 남겨보세요.</p>
              )}
            </div>
          </section>
          {actionError && (
            <p role="alert" className="motion-error">
              {actionError}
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
                    이 영상의 전문가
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
                {free
                  ? "무료"
                  : packageOnly
                    ? "패키지 전용"
                    : video.priceKrw.toLocaleString("ko-KR") + "원"}
              </strong>
              <span>{saleLabel}</span>
              {canView && !free && (
                <p>기존 이용 권한으로 시청·비교 분석을 이용할 수 있습니다.</p>
              )}
            </div>
            <p>
              전문가 영상 시청과 해당 영상을 기준으로 한 AI 비교 분석
              이용권입니다.
            </p>
            {squatPrecisionPending && (
              <p id="squat-precision-notice" role="status">
                현재 운동 분석을 준비 중입니다. 준비가 완료된 후 이용해 주세요.
              </p>
            )}
            {showVideoLoginNotice ? (
              <LoginRequiredNotice
                description="기준 영상은 로그인 없이 시청할 수 있습니다. 내 자세를 등록해 이 영상과 비교하려면 로그인해 주세요."
                returnPath={"/videos/" + video.referenceId}
              />
            ) : (
              <button
                className="motion-cta"
                type="button"
                disabled={!comparable || squatPrecisionPending}
                aria-describedby={
                  squatPrecisionPending ? "squat-precision-notice" : undefined
                }
                onClick={startPractice}
              >
                {squatPrecisionPending
                  ? "운동 분석 준비 중"
                  : comparable
                    ? "이 영상과 내 동작 비교하기 ↗"
                    : free
                      ? "기준 영상 분석 준비 중"
                      : canView
                        ? "기준 영상 분석 준비 중"
                        : packageOnly
                          ? "패키지 이용권 필요"
                          : "구매 후 이용 가능"}
              </button>
            )}
            {!canView && !free && access?.individuallyPurchasable === false && (
              <p>현재 개별 구매할 수 없는 영상입니다.</p>
            )}
            {!canView && access?.individuallyPurchasable && (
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
                    referenceId={id}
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
            {!canView &&
              access?.individuallyPurchasable &&
              paymentConfig.data?.enabled === false &&
              paymentConfig.data?.virtualPurchaseEnabled === true && (
                <button
                  type="button"
                  className="motion-cta"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setActionError("");
                    try {
                      if (!member) {
                        login();
                        return;
                      }
                      await commerceApi.purchaseVideo(id);
                      setAccess(await commerceApi.accessVideo(id));
                      setPurchaseNotice(
                        "테스트 구매 완료: 시청 및 자세 비교 이용 가능",
                      );
                    } catch (e) {
                      if (e.status === 401) {
                        login({ expired: true });
                      } else if (e.status === 409) {
                        setAccess(null);
                        const refreshed = await refreshPurchaseConflict(e, () =>
                          commerceApi.accessVideo(id),
                        );
                        setAccess(refreshed.data);
                        setActionError(refreshed.message);
                      } else setActionError(e.message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {member
                    ? "개별 영상 테스트 구매 (실제 결제 없음)"
                    : "로그인 후 구매"}
                </button>
              )}
            {!canView && access?.packageIds?.length > 0 && (
              <Link
                className="button dark"
                to={"/packages/" + access.packageIds[0]}
              >
                포함된 패키지 보기
              </Link>
            )}
            {purchaseNotice && (
              <p role="status" className="commerce-success">
                {purchaseNotice}
              </p>
            )}
            {!free && (
              <p className="motion-hint">
                실제 결제·이용 권한 검증 연결 전에는 유료 콘텐츠를 열지
                않습니다.
              </p>
            )}
          </section>
          {details.length > 0 && (
            <section className="motion-side-card">
              <h2>운동 정보</h2>
              <dl>
                {details.map(([key, value]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}
