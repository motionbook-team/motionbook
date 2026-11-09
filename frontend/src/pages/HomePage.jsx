import { useApp } from "../context/appContext.js";
import ExerciseCards from "../components/exercises/ExerciseCards.jsx";

/**
 * 사용자 홈: 서비스 소개와 운동 카드. 카드 자체는 공통 컴포넌트를 사용합니다.
 * 이 페이지는 다른 팀원의 서비스 코드를 직접 수정하지 않고 API를 통해 연결하도록 분리했습니다.
 */
export default function HomePage() {
  const { go, data, photos } = useApp();
  return (
    <main>
      <section className="hero">
        <img
          src="https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=1800&q=85"
          alt="체육관에서 운동하는 사람"
        />
        <div className="hero-shade"></div>
        <div className="shell hero-content">
          <p>운동 자세를 배우는 새로운 방법</p>
          <h1>
            움직임을 보고.
            <br />
            직접 해보고.
            <br />
            <em>차이를 발견하다.</em>
          </h1>
          <div className="hero-desc">
            운동의 시작은 내 움직임을 아는 것부터.
            <br />
            기준 동작을 따라 하고 나의 자세를 비교해 보세요.
          </div>
          <button className="button light" onClick={() => go("library")}>
            운동 찾아보기 <span>↗</span>
          </button>
        </div>
        <div className="hero-bottom shell">
          <span>Move with intention.</span>
          <span>01 / 03</span>
        </div>
      </section>
      <section className="shell section">
        <div className="section-intro">
          <div>
            <div className="eyeline">운동 라이브러리</div>
            <h2>
              오늘은 어떤 움직임을
              <br />
              연습할까요?
            </h2>
          </div>
          <div className="intro-right">
            <p>
              특별한 장비보다 중요한 건 정확하게 움직이는 습관입니다. 운동을
              선택하고 한 동작씩 익혀보세요.
            </p>
            <button className="underlink" onClick={() => go("library")}>
              전체 운동 보기 ↗
            </button>
          </div>
        </div>
        <ExerciseCards
          items={data.slice(0, 3)}
          onSelect={(exerciseId) => go("detail", exerciseId)}
        />
      </section>
      <section className="feature">
        <div className="shell feature-inner">
          <div>
            <div className="eyeline">동작 분석</div>
            <h2>
              느낌이 아닌,
              <br />
              움직임의 차이를.
            </h2>
            <p>
              기준 동작과 내가 촬영한 영상을 나란히 비교합니다. 관절의 움직임과
              타이밍을 확인하며 다음 연습의 방향을 찾아보세요.
            </p>
            <button className="button dark" onClick={() => go("studio")}>
              분석 스튜디오 보기 <span>↗</span>
            </button>
          </div>
          <div className="feature-images">
            <img src={photos[0]} alt="운동 기준 예시" />
            <img src={photos[1]} alt="운동 비교 예시" />
            <span>기준 동작</span>
            <span>나의 움직임</span>
          </div>
        </div>
      </section>
      <section className="shell closing">
        <h2>
          나에게 맞는 속도로,
          <br />한 동작씩.
        </h2>
        <button className="button dark" onClick={() => go("library")}>
          운동 시작하기 <span>↗</span>
        </button>
      </section>
    </main>
  );
}
