import { useState } from "react";
import { useApp } from "../context/appContext.js";
import ExpertState from "../components/experts/ExpertState.jsx";
import { findExpertsByName } from "./expertDirectory.js";
import styles from "./ExpertsPage.module.css";

const profilePhotos = [
  "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=750&h=1000&fit=crop&q=85",
  "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=750&h=1000&fit=crop&q=85",
  "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=750&h=1000&fit=crop&q=85",
];

/**
 * 전문가 찾기(A 영역): 이름 검색과 공개 프로필 탐색을 담당합니다.
 * 전문가 검색 로직은 expertDirectory.js를 사용합니다.
 */
export default function ExpertsPage() {
  const { experts, go, E } = useApp();
  const [query, setQuery] = useState("");
  const matches = findExpertsByName(experts ?? [], query);

  return (
    <main className="shell inner-page">
      <div className="eyeline">Expert library / Preview</div>
      <h1>전문가 찾기</h1>
      <p className="lead">
        분야별 전문가를 살펴보고 프로필과 등록한 영상을 확인해 보세요.
        아래 프로필은 시연용 예시입니다.
      </p>
      <div className={styles.toolbar}>
        <span className={styles.count} role="status">
          전문가 <strong>{matches.length}</strong>명
        </span>
        <label className={styles.search}>
          <span className={styles.srOnly}>전문가 이름</span>
          <input
            id="expert-query"
            type="search"
            autoComplete="off"
            value={query}
            placeholder="전문가 이름 검색"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      {matches.length ? (
        <div className="expert-profile-grid">
          {matches.map((expert) => (
            <button
              type="button"
              className="expert-profile-card"
              key={expert.id}
              onClick={() => {
                E(expert.id);
                go("expert-detail", expert.id);
              }}
            >
              <div className="expert-profile-photo">
                <img
                  src={profilePhotos[experts.indexOf(expert)] ?? profilePhotos[2]}
                  alt="프로필 예시 인물 사진"
                  loading="lazy"
                />
              </div>
              <span className="home-expert-field">{expert.field}</span>
              <h2>{expert.name}</h2>
              <p>{expert.bio}</p>
              <span className="expert-profile-link">프로필 보기 ↗</span>
            </button>
          ))}
        </div>
      ) : experts?.length ? (
        <ExpertState type="no-results" onAction={() => setQuery("")} />
      ) : (
        <ExpertState type="empty" />
      )}
    </main>
  );
}
