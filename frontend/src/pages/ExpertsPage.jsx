import { useApp } from "../context/appContext.js";

/**
 * 전문가 찾기(A 영역): 사람 기준으로 목록을 탐색하고 공개 프로필로 이동합니다.
 * 이 페이지는 다른 팀원의 서비스 코드를 직접 수정하지 않고 API를 통해 연결하도록 분리했습니다.
 */
export default function ExpertsPage() {
  const { experts, data, go, E } = useApp();
  return (
    <main className="shell inner-page">
      <div className="eyeline">Expert library / Preview</div>
      <h1>전문가 찾기</h1>
      <p className="lead">
        전문가가 등록한 기준 동작을 선택해 내 움직임과 비교하는 서비스입니다.
        아래 프로필은 시연용 예시입니다.
      </p>
      <div className="expert-grid">
        {experts.map((e) => (
          <article className="expert-card" key={e.id}>
            <div className="expert-avatar">{e.name.slice(0, 1)}</div>
            <div className="eyeline">{e.field}</div>
            <h2>{e.name}</h2>
            <p>{e.bio}</p>
            <div className="expert-meta">
              <span>
                {data.find((x) => x.id === e.exerciseId)?.name || "운동 미선정"}
              </span>
              <span>{e.price}</span>
            </div>
            <small>{e.videoName}</small>
            <button
              className="button dark block"
              onClick={() => {
                E(e.id);
                go("expert-detail", e.id);
              }}
            >
              프로필·기준 영상 보기 ↗
            </button>
          </article>
        ))}
      </div>
    </main>
  );
}
