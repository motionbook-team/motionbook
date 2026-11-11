import { useApp } from "../context/appContext.js";
import { useParams } from "react-router";
import { formatPrice } from "../data/demoData.js";

/**
 * 전문가 공개 프로필(A 영역): 전문가별 동작 영상 목록은 아직 가상 데이터입니다.
 * 이 페이지는 다른 팀원의 서비스 코드를 직접 수정하지 않고 API를 통해 연결하도록 분리했습니다.
 */
export default function ExpertDetailPage() {
  const { experts, data, go } = useApp();
  const { expertId } = useParams();
  const expert = experts.find((x) => x.id === Number(expertId)) ?? experts[0];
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
      <div className="expert-grid">
        {data.map((x) => (
          <article className="expert-panel" key={x.id}>
            <img className="expert-thumb" src={x.img} alt={x.name} />
            <h3>{x.name} 전문가 동작</h3>
            <p>판매 가격 예시 · {formatPrice(expert.price)}</p>
            <p className="fineprint">
              실제 영상과 구매 기능은 연결되지 않았습니다.
            </p>
            <button
              className="button dark"
              onClick={() => {
                go("studio", x.id);
              }}
            >
              이 동작과 비교하기 ↗
            </button>
          </article>
        ))}
      </div>
    </main>
  );
}
