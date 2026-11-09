import { useApp } from "../context/appContext.js";
import { useState } from "react";
import ExerciseCards from "../components/exercises/ExerciseCards.jsx";

/**
 * 운동 라이브러리(B 영역): 검색·분류는 현재 임시 목록 대상으로 동작합니다.
 * 이 페이지는 다른 팀원의 서비스 코드를 직접 수정하지 않고 API를 통해 연결하도록 분리했습니다.
 */
export default function LibraryPage() {
  const { go, data } = useApp();
  const [category, C] = useState("전체");
  const [search, S] = useState("");
  const filtered = data.filter(
    (x) =>
      (category === "전체" || x.cat === category) && x.name.includes(search),
  );
  return (
    <main className="shell inner-page">
      <div className="eyeline">Exercise library</div>
      <h1>
        운동 라이브러리 <sup>03</sup>
      </h1>
      <p className="lead">
        몸의 움직임을 익히는 세 가지 운동. 원하는 동작부터 시작해 보세요.
      </p>
      <div className="filters">
        <div>
          {["전체", "상체", "하체", "코어"].map((x) => (
            <button
              className={category === x ? "active" : ""}
              onClick={() => C(x)}
              key={x}
            >
              {x}
            </button>
          ))}
        </div>
        <input
          placeholder="운동 검색"
          value={search}
          onChange={(e) => S(e.target.value)}
          aria-label="운동 검색"
        />
      </div>
      <p className="result-count">{filtered.length}개 운동</p>
      <ExerciseCards
        items={filtered}
        onSelect={(exerciseId) => go("detail", exerciseId)}
      />
    </main>
  );
}
