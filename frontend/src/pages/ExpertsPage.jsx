import { useState } from "react";
import { Link } from "react-router";
import ExpertPhoto from "../components/experts/ExpertPhoto.jsx";
import ExpertState from "../components/experts/ExpertState.jsx";
import usePublicExperts from "../components/experts/usePublicExperts.js";
import { searchMockExperts } from "../data/mockExperts.js";
import styles from "./ExpertsPage.module.css";

export default function ExpertsPage() {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const { items, hasMore, loading, error, retry } = usePublicExperts(
    query.trim(),
    page,
  );

  const demoItems = page === 0 ? searchMockExperts(query) : [];
  const visibleItems = [...items, ...demoItems];

  function search(value) {
    setQuery(value);
    setPage(0);
  }

  return (
    <main className="shell inner-page">
      <h1>전문가 찾기</h1>
      <p className="lead">전문가의 프로필과 등록 영상을 확인해 보세요.</p>
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <span className={styles.srOnly}>전문가 이름 또는 전문 분야</span>
          <input
            id="expert-query"
            type="search"
            autoComplete="off"
            maxLength={100}
            value={query}
            placeholder="전문가 이름 또는 전문 분야 검색"
            onChange={(event) => search(event.target.value)}
          />
        </label>
      </div>
      <p className={styles.demoNotice}>
        MOCK 표시는 화면 확인을 위한 가상 계정이며 실제 회원이나 자격 정보가
        아닙니다.
      </p>
      {error && visibleItems.length > 0 && (
        <p className={styles.apiNotice} role="status">
          실제 등록 전문가를 불러오지 못해 가상 계정만 표시하고 있습니다.
        </p>
      )}
      {loading && visibleItems.length === 0 ? (
        <p role="status">전문가를 불러오는 중입니다.</p>
      ) : error && visibleItems.length === 0 ? (
        <ExpertState type="error" onAction={retry} />
      ) : visibleItems.length ? (
        <div className="expert-profile-grid">
          {visibleItems.map((expert) => (
            <Link
              className={"expert-profile-card " + styles.profileCard}
              key={expert.expertId}
              to={"/experts/" + expert.expertId}
            >
              <div className={"expert-profile-photo " + styles.profilePhoto}>
                <ExpertPhoto
                  name={expert.displayName}
                  url={expert.profileImageUrl}
                />
                {expert.isMock && (
                  <span className="expert-demo-badge">MOCK</span>
                )}
              </div>
              <span className="home-expert-field">
                {expert.specialties.join(" · ")}
              </span>
              <h2>{expert.displayName}</h2>
              {expert.bio && <p>{expert.bio}</p>}
              <span className="expert-profile-link">프로필 보기 ↗</span>
            </Link>
          ))}
        </div>
      ) : query.trim() ? (
        <ExpertState type="no-results" onAction={() => search("")} />
      ) : (
        <ExpertState type="empty" onAction={retry} />
      )}
      {(page > 0 || hasMore) && (
        <nav className={styles.pager} aria-label="전문가 목록 페이지">
          <button
            className="button"
            type="button"
            disabled={page === 0 || loading}
            onClick={() => setPage(page - 1)}
          >
            이전
          </button>
          <button
            className="button"
            type="button"
            disabled={!hasMore || loading}
            onClick={() => setPage(page + 1)}
          >
            다음
          </button>
        </nav>
      )}
    </main>
  );
}
