import { useApp } from "../context/appContext.js";
import { useParams } from "react-router";

/**
 * 운동 상세(B 영역): URL의 exerciseId로 운동을 읽어 새로고침 후에도 같은 운동을 표시합니다.
 * 이 페이지는 다른 팀원의 서비스 코드를 직접 수정하지 않고 API를 통해 연결하도록 분리했습니다.
 */
export default function ExerciseDetailPage() {
  const { go, data, chooseFile } = useApp();
  const { exerciseId } = useParams();
  const item = data.find((x) => x.code === exerciseId || x.id === Number(exerciseId)) ?? data[0];
  const id = item.id;
  return (
    <main className="shell detail inner-page">
      <button className="back" onClick={() => go("library")}>
        ← 동작 라이브러리
      </button>
      <div className="detail-grid">
        <div className="detail-image">
          <img src={item.img} alt={item.name + " 운동 이미지"} />
          <small>운동 이미지 / 동작 영상은 추후 등록</small>
        </div>
        <div className="detail-copy">
          <div className="eyeline">
            {item.cat} / {item.kind}
          </div>
          <h1>{item.name}</h1>
          <div className="en-title">{item.en}</div>
          <p>{item.desc}</p>
          <dl>
            <div>
              <dt>난이도</dt>
              <dd>입문</dd>
            </div>
            <div>
              <dt>권장 촬영 방향</dt>
              <dd>{item.view}</dd>
            </div>
            <div>
              <dt>촬영 대상</dt>
              <dd>전신 1명</dd>
            </div>
          </dl>
          <button
            className="button dark block"
            onClick={() => {
              chooseFile(null);
              go("studio", id);
            }}
          >
            이 동작 연습하기 <span>↗</span>
          </button>
          <small>동일한 방향에서 카메라를 고정하고 촬영해 주세요.</small>
        </div>
      </div>
      <div className="detail-guides">
        <div>
          <div className="eyeline">Movement guide</div>
          <h2>움직임 가이드</h2>
        </div>
        <ol>
          <li>카메라에 전신이 보이도록 위치를 잡습니다.</li>
          <li>전문가 동작의 움직임을 먼저 살펴봅니다.</li>
          <li>같은 방향에서 동작을 한 번 수행합니다.</li>
        </ol>
        <div>
          <div className="eyeline">Analysis focus</div>
          <h2>확인할 움직임</h2>
          <p>{item.desc}</p>
        </div>
      </div>
    </main>
  );
}
