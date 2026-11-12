import { useEffect, useMemo, useState } from "react";
import { referenceApi } from "../services/references.js";
import ReferenceCards from "../components/videos/ReferenceCards.jsx";
import VideoState from "../components/videos/VideoState.jsx";

import styles from "./LibraryPage.module.css";

export default function LibraryPage() {
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState("");
  const [priceFilter, setPriceFilter] = useState("all");
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const abort = new AbortController();
    referenceApi
      .list({}, { signal: abort.signal })
      .then((rows) => {
        if (abort.signal.aborted) return;
        setItems(rows);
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
      const matchesPrice =
        priceFilter === "all" ||
        (priceFilter === "free" && price === 0) ||
        (priceFilter === "paid" && price > 0);
      return matchesQuery && matchesPrice;
    });
  }, [items, query, priceFilter]);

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
        <div className={styles.tabs} aria-label="영상 가격 필터">
          {[
            { code: "all", label: "전체" },
            { code: "free", label: "무료" },
            { code: "paid", label: "유료" },
          ].map((choice) => (
            <button
              key={choice.code}
              type="button"
              aria-pressed={priceFilter === choice.code}
              className={priceFilter === choice.code ? styles.active : ""}
              onClick={() => setPriceFilter(choice.code)}
            >
              {choice.label}
            </button>
          ))}
        </div>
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
            <ReferenceCards items={filtered} />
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
    </main>
  );
}
