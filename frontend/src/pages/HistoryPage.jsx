import { useApp } from "../context/appContext.js";

/**
 * 내 분석 기록(C 영역): 결과 저장 API 연결 전에는 비어 있는 상태를 보여줍니다.
 * 이 페이지는 다른 팀원의 서비스 코드를 직접 수정하지 않고 API를 통해 연결하도록 분리했습니다.
 */
export default function HistoryPage() {
  const { go } = useApp();
  return (
    <main className="shell inner-page history">
      <div className="eyeline">My movement</div>
      <h1>내 운동 기록</h1>
      <div className="empty">
        <h2>아직 기록된 운동이 없습니다.</h2>
        <p>
          분석 서버와 기록 저장이 연결되면 이곳에서 운동 결과를 확인할 수
          있습니다.
        </p>
        <button className="button dark" onClick={() => go("library")}>
          운동 둘러보기 ↗
        </button>
      </div>
    </main>
  );
}
