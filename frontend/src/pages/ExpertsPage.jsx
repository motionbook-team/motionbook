import { useState } from "react";
import { useApp } from "../context/appContext.js";
import { findExpertsByName } from "./expertDirectory.js";
import styles from "./ExpertsPage.module.css";

const profilePhotos = [
  "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=750&h=1000&fit=crop&q=85",
  "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=750&h=1000&fit=crop&q=85",
  "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=750&h=1000&fit=crop&q=85",
];

/**
 * 전문가 찾기(A 영역): 사람 기준으로 목록을 탐색하고 공개 프로필로 이동합니다.
 * 이 페이지는 다른 팀원의 서비스 코드를 직접 수정하지 않고 API를 통해 연결하도록 분리했습니다.
 */
export default function ExpertsPage() {
  const { experts, go, E } = useApp();
  const [query, setQuery] = useState("");
  const matches = findExpertsByName(experts, query);

  return (
    <main className="shell inner-page">
      <div className="eyeline">Expert library / Preview</div>
      <h1>전문가 찾기</h1>
      <p className="lead">
        분야별 전문가를 살펴보고 프로필과 등록한 영상을 확인해 보세요. 아래
        프로필은 시연용 예시입니다.
      </p>
      <div className={styles.search}>
        <label htmlFor="expert-query">전문가 이름</label>
        <input
          id="expert-query"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <p role="status">
          {matches.length > 0
            ? `전문가 ${matches.length}명`
            : "검색 결과가 없습니다."}
        </p>
      </div>
      <div className="expert-profile-grid">
        {matches.map((e) => (
          <button
            type="button"
            className="expert-profile-card"
            key={e.id}
            onClick={() => {
              E(e.id);
              go("expert-detail", e.id);
            }}
          >
            <div className="expert-profile-photo">
              <img
                src={profilePhotos[experts.indexOf(e)] ?? profilePhotos[2]}
                alt="프로필 예시 인물 사진"
                loading="lazy"
              />
            </div>
            <span className="home-expert-field">{e.field}</span>
            <h2>{e.name}</h2>
            <p>{e.bio}</p>
            <span className="expert-profile-link">프로필 보기 ↗</span>
          </button>
        ))}
      </div>
    </main>
  );
}
