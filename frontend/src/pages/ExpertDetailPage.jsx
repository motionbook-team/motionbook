import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import ExpertPhoto from "../components/experts/ExpertPhoto.jsx";
import { commerceApi } from "../services/commerce.js";
import { expertProfileApi } from "../services/expertProfiles.js";
import { mergePublicCatalog } from "../services/publicCatalog.js";
import { referenceApi } from "../services/references.js";
import {
  getThumbnail,
  packageThumbnailUrl,
  videoThumbnailUrl,
} from "../services/thumbnails.js";
import {
  getMockContentPresentation,
  getMockExpertPresentation,
  isDemoExpert,
} from "../data/mockExpertPresentation.js";
import { mockExpertForCatalogItem } from "../data/mockExpertAssignments.js";
import styles from "./ExpertDetailPage.module.css";

const EMPTY_ITEMS = Object.freeze([]);

const formatPrice = (value) =>
  Number(value || 0).toLocaleString("ko-KR") + "원";

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(total / 60)}분 ${total % 60}초`;
}

function ExpertContentCard({ item }) {
  const isPackage = Boolean(item.packageId);
  const referenceId = isPackage
    ? item.videos?.[0]?.referenceId
    : item.referenceId;
  const cachedThumbnail =
    !isPackage && referenceId ? getThumbnail(referenceId) : null;
  const thumbnailUrl = isPackage
    ? packageThumbnailUrl(item.packageId)
    : referenceId
      ? videoThumbnailUrl(referenceId)
      : null;
  const presentation = getMockContentPresentation(item);
  const imageSource =
    cachedThumbnail || presentation?.thumbnail || thumbnailUrl;
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const href = isPackage
    ? "/packages/" + item.packageId
    : "/videos/" + item.referenceId;
  const imageFallback = presentation?.thumbnail;
  const priceLabel =
    !isPackage && item.accessMode === "PACKAGE_ONLY"
      ? "패키지 전용"
      : Number(item.priceKrw) === 0
        ? "무료"
        : formatPrice(item.priceKrw);
  const countLabel = isPackage
    ? `${item.videos?.length || 0}개 영상`
    : formatDuration(item.durationSeconds);
  const description =
    presentation?.description ||
    item.description ||
    "전문가가 등록한 운동 콘텐츠입니다.";

  return (
    <article className={styles.contentCard}>
      <div
        className={styles.poster}
        style={
          imageFallback
            ? {
                backgroundImage: `linear-gradient(90deg, rgba(16, 29, 21, .84), rgba(16, 29, 21, .08)), url("${imageFallback}")`,
              }
            : undefined
        }
      >
        {!thumbnailFailed && imageSource && (
          <img
            className={styles.posterImage}
            src={imageSource}
            alt=""
            loading="lazy"
            onError={() => setThumbnailFailed(true)}
          />
        )}
        <div className={styles.posterShade} />
        <div className={styles.posterTopline}>
          <span>{isPackage ? "PACKAGE" : "SINGLE VIDEO"}</span>
          <span>{countLabel}</span>
        </div>
        <div className={styles.posterCopy}>
          <strong>{presentation?.headline || item.title}</strong>
          <span>
            {presentation?.exerciseText ||
              item.exerciseName ||
              "운동 동작 콘텐츠"}
          </span>
        </div>
        <Link
          className={styles.posterLink}
          to={href}
          aria-label={`${item.title} ${isPackage ? "패키지 보기" : "영상 보기"}`}
        />
      </div>
      <div className={styles.cardBody}>
        <div className={styles.cardEyebrow}>
          {isPackage ? "PACKAGE" : "SINGLE VIDEO"}
        </div>
        <h3>
          <Link to={href}>{item.title}</Link>
        </h3>
        <p className={styles.cardDescription}>{description}</p>
        <div className={styles.cardFooter}>
          <div className={styles.cardPrice}>{priceLabel}</div>
          <Link className={styles.cardAction} to={href}>
            {isPackage ? "패키지 보기" : "영상 보기"}
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </article>
  );
}

export default function ExpertDetailPage() {
  const { expertId } = useParams();
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState(null);
  const [filterState, setFilterState] = useState({ expertId, value: "all" });
  const [sortState, setSortState] = useState({ expertId, value: "newest" });
  const contentFilter =
    filterState.expertId === expertId ? filterState.value : "all";
  const sortOrder =
    sortState.expertId === expertId ? sortState.value : "newest";
  const key = expertId + ":" + attempt;

  useEffect(() => {
    const abort = new AbortController();
    const update = (data) => {
      if (!abort.signal.aborted) setResponse({ key, ...data });
    };
    async function load() {
      let profile;
      try {
        profile = await expertProfileApi.detail(expertId, abort.signal);
      } catch (error) {
        update({ profileError: error });
        return;
      }
      update({ profile });
      if (abort.signal.aborted) return;
      try {
        const [videos, packages, rights] = await Promise.all([
          referenceApi.list({}, { signal: abort.signal }),
          commerceApi.packages(),
          commerceApi.catalogAccess(),
        ]);
        const items = mergePublicCatalog(videos, packages, rights)
          .filter((item) => {
            const assignedExpert = mockExpertForCatalogItem(item);
            return (assignedExpert?.expertId ?? item.expertId) === expertId;
          })
          .map((item) => ({ ...item, expertDisplayName: profile.displayName }));
        update({ profile, items });
      } catch (error) {
        update({ profile, contentError: error });
      }
    }
    load();
    return () => abort.abort();
  }, [expertId, key]);

  const current = response?.key === key ? response : null;
  const expert = current?.profile;
  const isDemo = isDemoExpert(expertId);
  const retry = () => setAttempt((value) => value + 1);
  const items = current?.items ?? EMPTY_ITEMS;
  const packages = items.filter((item) => Boolean(item.packageId));
  const videos = items.filter((item) => !item.packageId);
  const itemsLoaded = Array.isArray(current?.items);
  const specialties = Array.isArray(expert?.specialties)
    ? expert.specialties
    : [];
  const presentation = getMockExpertPresentation(expert);
  const career =
    expert?.experienceSummary ||
    expert?.career ||
    (Array.isArray(expert?.credentials) && expert.credentials.length > 0
      ? expert.credentials.join(" · ")
      : "경력 정보가 등록되지 않았습니다.");
  const philosophy =
    expert?.coachingPhilosophy ||
    presentation?.intro ||
    "지도 철학이 아직 등록되지 않았습니다.";

  const visibleItems = useMemo(() => {
    let result = items;
    if (contentFilter === "package")
      result = items.filter((item) => Boolean(item.packageId));
    if (contentFilter === "video")
      result = items.filter((item) => !item.packageId);
    if (sortOrder === "title")
      result = [...result].sort((a, b) =>
        a.title.localeCompare(b.title, "ko-KR"),
      );
    else if (sortOrder === "price")
      result = [...result].sort(
        (a, b) => Number(a.priceKrw || 0) - Number(b.priceKrw || 0),
      );
    return result;
  }, [items, contentFilter, sortOrder]);

  return (
    <main className={`shell inner-page ${styles.page}`}>
      <div className={styles.breadcrumb}>
        <Link to="/experts">← 전문가 목록</Link>
        <span aria-hidden="true">›</span>
        <span>전문가</span>
        <span aria-hidden="true">›</span>
        <span>{expert?.displayName || "전문가 프로필"}</span>
      </div>

      {current?.profileError ? (
        current.profileError.status === 404 ||
        current.profileError.status === 400 ? (
          <section className={styles.statusPanel}>
            <h1>전문가를 찾을 수 없습니다.</h1>
            <Link className={styles.secondaryAction} to="/experts">
              전문가 목록으로 돌아가기
            </Link>
          </section>
        ) : (
          <p className={styles.errorMessage} role="alert">
            프로필을 불러오지 못했습니다.{" "}
            <button
              className={styles.retryButton}
              type="button"
              onClick={retry}
            >
              다시 시도
            </button>
          </p>
        )
      ) : !expert ? (
        <p className={styles.loadingMessage} role="status">
          공개 프로필을 불러오는 중입니다.
        </p>
      ) : (
        <>
          <div className={styles.pageHeading}>
            <h1>전문가 프로필</h1>
            <span className={styles.headingRule} />
            <p>운동 전문가의 전문 분야, 철학, 그리고 콘텐츠를 만나보세요.</p>
          </div>

          <section
            className={styles.hero}
            style={
              presentation?.heroImage
                ? { "--hero-image": `url("${presentation.heroImage}")` }
                : undefined
            }
          >
            <div className={styles.heroProfile}>
              <div className={styles.heroPhoto}>
                <ExpertPhoto
                  name={expert.displayName}
                  url={expert.profileImageUrl || presentation?.profileImage}
                />
              </div>
              <div className={styles.heroCopy}>
                <div className={styles.nameLine}>
                  <h2>{expert.displayName}</h2>
                  {isDemo && <span className={styles.demoBadge}>DEMO</span>}
                </div>
                {specialties.length > 0 && (
                  <div className={styles.specialtyTags}>
                    {specialties.slice(0, 3).map((specialty) => (
                      <span key={specialty}>{specialty}</span>
                    ))}
                  </div>
                )}
                <div className={styles.philosophyLine}>
                  <span>지도 철학</span>
                  <p>{philosophy}</p>
                </div>
              </div>
            </div>
          </section>

          {isDemo && (
            <div className={styles.mockNotice}>
              <span aria-hidden="true">i</span>
              <p>
                데모용 가상 전문가 계정입니다. 실제 회원이나 자격 정보가
                아닙니다.
              </p>
            </div>
          )}

          <section className={styles.infoSection} aria-label="전문가 소개">
            <div className={styles.infoRow}>
              <h2>자기소개</h2>
              <p>
                {presentation?.about ||
                  expert.bio ||
                  "소개가 등록되지 않았습니다."}
              </p>
            </div>
            <div className={styles.infoRow}>
              <h2>경력</h2>
              <p>{career}</p>
            </div>
          </section>

          <section className={styles.contentSection}>
            <div className={styles.contentHeading}>
              <div>
                <h2>공개 영상 및 패키지</h2>
                <p>
                  {expert.displayName} 전문가의 전체 콘텐츠를 확인하고, 원하는
                  방식으로 학습해보세요.
                </p>
              </div>
              <strong>전체 {itemsLoaded ? items.length : "—"}개</strong>
            </div>
            <div className={styles.contentToolbar}>
              <div
                className={styles.contentFilters}
                role="group"
                aria-label="콘텐츠 유형"
              >
                {[
                  ["all", `전체 (${items.length})`],
                  ["package", `패키지 (${packages.length})`],
                  ["video", `단일 영상 (${videos.length})`],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={
                      contentFilter === value ? styles.activeFilter : ""
                    }
                    aria-pressed={contentFilter === value}
                    onClick={() => setFilterState({ expertId, value })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className={styles.sortControl}>
                <span>정렬</span>
                <select
                  value={sortOrder}
                  onChange={(event) =>
                    setSortState({ expertId, value: event.target.value })
                  }
                >
                  <option value="newest">기본순</option>
                  <option value="title">이름순</option>
                  <option value="price">가격 낮은순</option>
                </select>
              </label>
            </div>

            {current.contentError ? (
              <div className={styles.statusPanel} role="alert">
                <p>콘텐츠를 불러오지 못했습니다.</p>
                <button
                  className={styles.retryButton}
                  type="button"
                  onClick={retry}
                >
                  다시 시도
                </button>
              </div>
            ) : !itemsLoaded ? (
              <p className={styles.loadingMessage} role="status">
                공개 콘텐츠를 불러오는 중입니다.
              </p>
            ) : visibleItems.length > 0 ? (
              <div className={styles.contentGrid}>
                {visibleItems.map((item) => (
                  <ExpertContentCard
                    key={item.packageId || item.referenceId}
                    item={item}
                  />
                ))}
              </div>
            ) : (
              <div className={styles.emptyContent}>
                <strong>표시할 콘텐츠가 없습니다.</strong>
                <p>
                  다른 유형을 선택하거나 전문가가 새 콘텐츠를 공개하면 여기에
                  표시됩니다.
                </p>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
