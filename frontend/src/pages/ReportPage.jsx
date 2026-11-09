import { useApp } from "../context/appContext.js";
import { formatPrice } from "../data/demoData.js";

/**
 * 결과 리포트(C 영역): 그래프·피드백은 시연값이며 YOLO가 생성한 실제 결과가 아닙니다.
 * 이 페이지는 다른 팀원의 서비스 코드를 직접 수정하지 않고 API를 통해 연결하도록 분리했습니다.
 */
export default function ReportPage() {
  const { expert, item, videoUrl, file, go } = useApp();
  return (
    <main className="shell inner-page">
      <div className="eyeline">Analysis / Demo</div>
      <h1>동작 비교 리포트</h1>
      <p className="lead">
        기준 동작과 내 움직임을 비교하는 분석 화면 예시입니다.
      </p>
      <div className="warning">
        현재 수치와 그래프는 시연용 샘플이며 실제 관절 분석 결과가 아닙니다.
      </div>
      <div className="comparison">
        <div>
          <h3>01　{expert.name} 기준 동작</h3>
          <img src={item.img} alt="기준 이미지" />
          <small>
            기준 영상 영역 · 샘플 · {formatPrice(expert.price)} (판매 예시)
          </small>
        </div>
        <div>
          <h3>02　내 움직임</h3>
          {videoUrl ? (
            <video src={videoUrl} controls playsInline />
          ) : (
            <div className="no-video">아직 제출한 영상이 없습니다.</div>
          )}
          <small>{file?.name || "사용자 영상 영역"}</small>
        </div>
      </div>
      <div className="report-lower">
        <section>
          <div className="eyeline">Joint movement</div>
          <h2>관절 움직임 비교</h2>
          <p>실제 구현 시 프레임별 관절 각도를 동일한 시간축에서 비교합니다.</p>
          <div className="graph">
            <strong>
              각도 변화 <small>예시 그래프</small>
            </strong>
            <svg
              aria-label="동작 각도 비교 예시 그래프"
              viewBox="0 0 600 160"
              preserveAspectRatio="none"
            >
              <path
                d="M0 42H600M0 85H600M0 128H600"
                stroke="#ddd"
                fill="none"
              />
              <path
                d="M0 35C110 30 130 125 230 120S370 23 450 53S550 125 600 98"
                fill="none"
                stroke="#263c30"
                strokeWidth="3"
              />
              <path
                d="M0 48C110 39 140 111 230 112S370 39 450 68S550 136 600 106"
                fill="none"
                stroke="#b77962"
                strokeWidth="3"
                strokeDasharray="8 6"
              />
            </svg>
            <small>실선: 기준 동작　점선: 사용자 동작</small>
          </div>
        </section>
        <section>
          <div className="eyeline">Feedback preview</div>
          <h2>동작 피드백</h2>
          <p>운동별 주요 관절의 움직임 차이를 표시할 영역입니다.</p>
          {["관절 굽힘", "몸통 정렬", "동작 타이밍"].map((x) => (
            <div className="feedback" key={x}>
              <b>{x}</b>
              <small>분석 데이터 연결 예정</small>
            </div>
          ))}
          <button className="underlink" onClick={() => go("studio")}>
            다른 영상 분석하기 ↗
          </button>
        </section>
      </div>
    </main>
  );
}
