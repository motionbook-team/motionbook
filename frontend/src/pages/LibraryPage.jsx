import { useEffect, useMemo, useState } from "react";
import { referenceApi } from "../services/references.js";
import { commerceApi } from "../services/commerce.js";
import ReferenceCards from "../components/videos/ReferenceCards.jsx";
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
  const [query, setQuery] = useState("");
  const [priceFilter, setPriceFilter] = useState("all");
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
    ])
      .then(([rows, rights, packages]) => {
        if (abort.signal.aborted) return;
        const byId = new Map(rights.map((right) => [right.referenceId, right]));
        setItems([
          ...rows.map((item) => ({
            ...item,
            accessMode:
              byId.get(item.referenceId)?.accessMode ?? item.accessMode,
            accessible: byId.get(item.referenceId)?.accessible ?? false,
          })),
          ...packages.map((item) => ({
            ...item,
            accessMode: item.priceKrw === 0 ? "FREE" : "INDIVIDUAL",
            kind: "PACKAGE",
          })),
        ]);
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
    const keyword = query.trim().toLocaleLowerCase("ko-KR");
    return items.filter((item) => {
      const matchesQuery = item.title
        .toLocaleLowerCase("ko-KR")
        .includes(keyword);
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
      return matchesQuery && matchesPrice && matchesBody && matchesRange;
    });
  }, [items, query, priceFilter, bodyFilter, minPrice, maxPrice]);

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
        <label className={styles.search}>
          <span className={styles.srOnly}>영상 검색</span>
          <input
            value={query}
            type="search"
            placeholder="영상 제목 검색"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>

      <div className={styles.catalogLayout}>
        <aside className={styles.filters} aria-label="운동 콘텐츠 필터">
          <h2>필터</h2>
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
          <button
            type="button"
            className={styles.reset}
            onClick={() => {
              setBodyFilter("all");
              setPriceFilter("all");
              setMinPrice(0);
              setMaxPrice(1000000);
              setQuery("");
            }}
          >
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
                공개 영상 <strong>{filtered.length}</strong>개
              </p>
              {filtered.length ? (
                <ReferenceCards items={filtered} libraryStyle />
              ) : (
                <VideoState
                  type={items.length === 0 ? "empty" : "no-results"}
                  onAction={
                    items.length === 0
                      ? retry
                      : () => {
                          setQuery("");
                          setPriceFilter("all");
                        }
                  }
                />
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
