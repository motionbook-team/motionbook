import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { referenceApi } from "../services/references.js";
import { commerceApi } from "../services/commerce.js";
import { expertProfileApi } from "../services/expertProfiles.js";
import {
  attachPublicExpertNames,
  mergePublicCatalog,
} from "../services/publicCatalog.js";
import ReferenceCards from "../components/videos/ReferenceCards.jsx";
import CatalogCarousel from "../components/videos/CatalogCarousel.jsx";
import { chooseLibrarySections } from "./librarySections.js";
import { matchesLibrarySearch } from "./librarySearch.js";
import VideoState from "../components/videos/VideoState.jsx";

import styles from "./LibraryPage.module.css";

const BODY_GROUP_PATTERNS = {
  upper:
    /push|bench|pull|curl|press|row|푸쉬|팔굽|벤치|풀업|턱걸이|어깨|가슴|등|팔|덤벨/,
  lower: /squat|lunge|deadlift|calf|스쿼트|런지|데드리프트|하체|종아리|힙|레그/,
  core: /plank|crunch|sit.?up|플랭크|크런치|복근|코어|윗몸/,
  full: /burpee|버피|전신|마운틴/,
  stretch: /stretch|yoga|스트레칭|요가/,
};

export default function LibraryPage() {
  const [items, setItems] = useState([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const fullView = searchParams.get("view");
  const isFullView = fullView === "packages" || fullView === "videos";
  const [query, setQuery] = useState("");
  const [searchField, setSearchField] = useState("title");
  const [priceFilter, setPriceFilter] = useState("all");
  const [contentFilter, setContentFilter] = useState("all");
  const [bodyFilter, setBodyFilter] = useState("all");
  const [minPrice, setMinPrice] = useState(0);
  const [maxPrice, setMaxPrice] = useState(1000000);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const abort = new AbortController();
    Promise.all([
      referenceApi.list({}, { signal: abort.signal }),
      commerceApi.catalogAccess(),
      commerceApi.packages(),
      expertProfileApi.list({ page: 0, size: 100 }, abort.signal),
    ])
      .then(([rows, rights, packages, expertPage]) => {
        if (abort.signal.aborted) return;
        const catalog = mergePublicCatalog(rows, packages, rights);
        setItems(attachPublicExpertNames(catalog, expertPage.items ?? []));
        setError(null);
      })
      .catch((err) => {
        if (abort.signal.aborted) return;
        setError(err);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [refreshKey]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      const matchesType =
        contentFilter === "all" ||
        (contentFilter === "package"
          ? Boolean(item.packageId)
          : !item.packageId);
      const matchesQuery = matchesLibrarySearch(item, query, searchField);
      const price = Number(item.priceKrw);
      const isFree = item.accessMode ? item.accessMode === "FREE" : price === 0;
      const packageOnly = item.accessMode === "PACKAGE_ONLY";
      const matchesPrice =
        priceFilter === "all" ||
        (priceFilter === "free" && isFree) ||
        (priceFilter === "paid" && !isFree);
      const exercise =
        `${item.exerciseId || ""} ${item.title} ${item.videos?.map((video) => video.title).join(" ") || ""}`.toLocaleLowerCase(
          "ko-KR",
        );
      const matchesBody =
        bodyFilter === "all" || BODY_GROUP_PATTERNS[bodyFilter]?.test(exercise);
      const matchesRange =
        priceFilter !== "paid" ||
        packageOnly ||
        (price >= minPrice && price <= maxPrice);
      return (
        matchesType &&
        matchesQuery &&
        matchesPrice &&
        matchesBody &&
        matchesRange
      );
    });
  }, [
    items,
    query,
    searchField,
    priceFilter,
    bodyFilter,
    contentFilter,
    minPrice,
    maxPrice,
  ]);

  const requestedPage = Number(searchParams.get("page") || 1);
  const {
    packageItems,
    videoItems,
    visiblePackages,
    visibleVideos,
    page,
    pageCount,
  } = chooseLibrarySections(filtered, fullView, requestedPage);

  function navigatePage(nextPage) {
    const next = new URLSearchParams(searchParams);
    if (nextPage <= 1) next.delete("page");
    else next.set("page", String(nextPage));
    setSearchParams(next);
  }

  function pagination() {
    if (!isFullView || pageCount < 2) return null;
    return (
      <nav className={styles.pagination} aria-label="콘텐츠 페이지 이동">
        <button
          type="button"
          disabled={page === 1}
          onClick={() => navigatePage(page - 1)}
          aria-label="이전 페이지"
        >
          이전
        </button>
        {Array.from({ length: pageCount }, (_, index) => index + 1).map(
          (number) => (
            <button
              key={number}
              type="button"
              aria-current={number === page ? "page" : undefined}
              className={number === page ? styles.activePage : undefined}
              onClick={() => navigatePage(number)}
            >
              {number}
            </button>
          ),
        )}
        <button
          type="button"
          disabled={page === pageCount}
          onClick={() => navigatePage(page + 1)}
          aria-label="다음 페이지"
        >
          다음
        </button>
      </nav>
    );
  }

  function resetFilters() {
    setContentFilter("all");
    setSearchParams({});
    setBodyFilter("all");
    setPriceFilter("all");
    setMinPrice(0);
    setMaxPrice(1000000);
    setQuery("");
    setSearchField("title");
  }

  function retry() {
    setLoading(true);
    setError(null);
    setRefreshKey((value) => value + 1);
  }

  return (
    <main className="shell inner-page">
      <div className="eyeline">LIBRARY</div>
      <h1>라이브러리</h1>
      <p className="lead">
        전문가가 등록한 다양한 움직임을 살펴보세요. 동작 분석을 통과해 공개된
        실제 영상만 표시됩니다.
      </p>

      <div className={styles.toolbar}>
        <label className={styles.searchField}>
          <span className={styles.srOnly}>검색 기준</span>
          <select
            aria-label="검색 기준"
            value={searchField}
            onChange={(event) => setSearchField(event.target.value)}
          >
            <option value="title">영상 제목</option>
            <option value="expert">전문가 이름</option>
          </select>
        </label>
        <label className={styles.search}>
          <span className={styles.srOnly}>영상 검색</span>
          <input
            value={query}
            type="search"
            placeholder={
              searchField === "expert" ? "전문가 이름 검색" : "영상 제목 검색"
            }
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>

      <div className={styles.catalogLayout}>
        <aside className={styles.filters} aria-label="운동 콘텐츠 필터">
          <h2>필터</h2>
          <section className={styles.filterGroup}>
            <h3>콘텐츠 유형</h3>
            {[
              ["all", "전체"],
              ["package", "패키지"],
              ["video", "단일 영상"],
            ].map(([value, label]) => (
              <label key={value} className={styles.filterOption}>
                <input
                  type="radio"
                  name="library-content-type"
                  checked={contentFilter === value}
                  onChange={() => {
                    setContentFilter(value);
                    setSearchParams({});
                  }}
                />
                {label}
              </label>
            ))}
          </section>
          <section className={styles.filterGroup}>
            <h3>운동 부위</h3>
            {[
              ["all", "전체"],
              ["upper", "상체"],
              ["lower", "하체"],
              ["core", "코어"],
              ["full", "전신"],
              ["stretch", "스트레칭"],
            ].map(([value, label]) => (
              <label key={value} className={styles.filterOption}>
                <input
                  type="radio"
                  name="library-body"
                  checked={bodyFilter === value}
                  onChange={() => setBodyFilter(value)}
                />
                {label}
              </label>
            ))}
          </section>
          <section className={styles.filterGroup}>
            <h3>가격</h3>
            {[
              ["all", "전체"],
              ["free", "무료"],
              ["paid", "유료"],
            ].map(([value, label]) => (
              <label key={value} className={styles.filterOption}>
                <input
                  type="radio"
                  name="library-price"
                  checked={priceFilter === value}
                  onChange={() => setPriceFilter(value)}
                />
                {label}
              </label>
            ))}
            {priceFilter === "paid" && (
              <div className={styles.priceRange}>
                <span>{"\uAC00\uACA9\uB300 \uC124\uC815"}</span>
                <div className={styles.rangeValues}>
                  <output>
                    {minPrice.toLocaleString("ko-KR")}
                    {"\uC6D0"}
                  </output>
                  <span>~</span>
                  <output>
                    {maxPrice.toLocaleString("ko-KR")}
                    {"\uC6D0"}
                  </output>
                </div>
                <div className={styles.rangeTrack}>
                  <div
                    className={styles.rangeSelected}
                    style={{
                      left: `${minPrice / 10000}%`,
                      right: `${100 - maxPrice / 10000}%`,
                    }}
                  />
                  <input
                    type="range"
                    min="0"
                    max="1000000"
                    step="10000"
                    value={minPrice}
                    aria-label={"\uCD5C\uC18C \uAC00\uACA9"}
                    onChange={(event) =>
                      setMinPrice(
                        Math.min(Number(event.target.value), maxPrice),
                      )
                    }
                  />
                  <input
                    type="range"
                    min="0"
                    max="1000000"
                    step="10000"
                    value={maxPrice}
                    aria-label={"\uCD5C\uB300 \uAC00\uACA9"}
                    onChange={(event) =>
                      setMaxPrice(
                        Math.max(Number(event.target.value), minPrice),
                      )
                    }
                  />
                </div>
                <div className={styles.rangeLimits}>
                  <span>0{"\uC6D0"}</span>
                  <span>100{"\uB9CC\uC6D0"}</span>
                </div>
              </div>
            )}
          </section>
          <button type="button" className={styles.reset} onClick={resetFilters}>
            필터 초기화
          </button>
        </aside>
        <div className={styles.results}>
          {loading ? (
            <div className={styles.status} role="status">
              영상을 불러오는 중입니다.
            </div>
          ) : error ? (
            <VideoState type="error" onAction={retry} />
          ) : (
            <>
              <p className={styles.count}>
                공개 콘텐츠{" "}
                <strong>
                  {isFullView
                    ? fullView === "packages"
                      ? packageItems.length
                      : videoItems.length
                    : filtered.length}
                </strong>
                개
              </p>
              {(isFullView
                ? fullView === "packages"
                  ? packageItems.length
                  : videoItems.length
                : filtered.length) > 0 ? (
                <div className={styles.contentSections}>
                  {packageItems.length > 0 && fullView !== "videos" && (
                    <section
                      className={styles.contentSection}
                      aria-labelledby="package-section-title"
                    >
                      <div className={styles.sectionHeading}>
                        <div>
                          <span className={styles.sectionEyebrow}>PACKAGE</span>
                          <h2 id="package-section-title">운동 패키지</h2>
                        </div>
                        <div className={styles.sectionActions}>
                          <span className={styles.sectionCount}>
                            {packageItems.length}개
                          </span>
                        </div>
                      </div>
                      <div className={styles.sectionSubrow}>
                        <p>여러 강의를 하나로 묶은 콘텐츠</p>
                        <Link
                          to={
                            isFullView ? "/library" : "/library?view=packages"
                          }
                          onClick={() => setContentFilter("all")}
                          className={styles.viewAll}
                        >
                          {isFullView
                            ? "라이브러리로 돌아가기"
                            : "패키지 전체보기"}{" "}
                          <span aria-hidden="true">→</span>
                        </Link>
                      </div>
                      {isFullView ? (
                        <ReferenceCards items={visiblePackages} libraryStyle />
                      ) : (
                        <CatalogCarousel
                          items={visiblePackages}
                          label="운동 패키지"
                        />
                      )}
                      {isFullView && pagination()}
                    </section>
                  )}
                  {videoItems.length > 0 && fullView !== "packages" && (
                    <section
                      className={styles.contentSection}
                      aria-labelledby="video-section-title"
                    >
                      <div className={styles.sectionHeading}>
                        <div>
                          <span className={styles.sectionEyebrow}>
                            SINGLE VIDEO
                          </span>
                          <h2 id="video-section-title">단일 영상</h2>
                        </div>
                        <div className={styles.sectionActions}>
                          <span className={styles.sectionCount}>
                            {videoItems.length}개
                          </span>
                        </div>
                      </div>
                      <div className={styles.sectionSubrow}>
                        <p>개별 영상으로 살펴보는 동작 콘텐츠</p>
                        <Link
                          to={isFullView ? "/library" : "/library?view=videos"}
                          onClick={() => setContentFilter("all")}
                          className={styles.viewAll}
                        >
                          {isFullView
                            ? "라이브러리로 돌아가기"
                            : "영상 전체보기"}{" "}
                          <span aria-hidden="true">→</span>
                        </Link>
                      </div>
                      {isFullView ? (
                        <ReferenceCards items={visibleVideos} libraryStyle />
                      ) : (
                        <CatalogCarousel
                          items={visibleVideos}
                          label="단일 영상"
                        />
                      )}
                      {isFullView && pagination()}
                    </section>
                  )}
                </div>
              ) : (
                <VideoState
                  type={items.length === 0 ? "empty" : "no-results"}
                  onAction={items.length === 0 ? retry : resetFilters}
                />
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
