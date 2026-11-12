import { useApp } from "../context/appContext.js";
import { useParams } from "react-router";

/**
 * 전문가 공개 프로필(A 영역): 등록 영상은 전문가 UUID 연결 후 조회합니다.
 * 이 페이지는 다른 팀원의 서비스 코드를 직접 수정하지 않고 API를 통해 연결하도록 분리했습니다.
 */
export default function ExpertDetailPage() {
  const { experts, go } = useApp();
  const { expertId } = useParams();
  const expert = experts.find((person) => String(person.id) === expertId);

  if (!expert) {
    return (
      <main className="shell inner-page">
        <button className="back" onClick={() => go("experts")}>
          ← 전문가 목록
        </button>
        <h1>전문가를 찾을 수 없습니다.</h1>
      </main>
    );
  }

  return (
    <main className="shell inner-page">
      <button className="back" onClick={() => go("experts")}>
        ← 전문가 목록
      </button>
      <div className="eyeline">Expert profile / Demo</div>
      <h1>{expert.name}</h1>
      <p className="lead">
        {expert.field} · {expert.bio}
      </p>
      <h2>등록 동작 영상</h2>
      <div className="expert-panel">
        <p>
          시연용 프로필입니다. 이 전문가에게 연결된 영상 정보는 준비 중입니다.
        </p>
        <p className="fineprint">
          영상 상품에는 영상 시청과 해당 영상을 활용한 AI 분석 이용 권한이 함께
          제공됩니다.
        </p>
        <button className="button dark" onClick={() => go("library")}>
          공개 영상 둘러보기 ↗
        </button>
      </div>
    </main>
  );
}
