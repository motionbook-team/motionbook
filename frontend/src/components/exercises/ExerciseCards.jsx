/**
 * 홈과 운동 라이브러리가 공유하는 운동 카드입니다.
 * 목록 클릭만 담당하고, 상세 페이지로 이동하는 방법은 상위에서 주입합니다.
 */
export default function ExerciseCards({ items, onSelect }) {
  return (
    <div className="cards">
      {items.map((exercise) => (
        <article className="card" key={exercise.id}>
          <button className="card-photo" onClick={() => onSelect(exercise.code)}>
            <img src={exercise.img} alt={exercise.name + " 운동 참고 이미지"} />
            <span>↗</span>
          </button>
          <div className="card-meta">
            {exercise.cat} / {exercise.kind}
          </div>
          <button className="card-name" onClick={() => onSelect(exercise.code)}>
            {exercise.name}
            <small>{exercise.en}</small>
          </button>
          <p className="card-sub">입문　|　{exercise.view} 촬영</p>
        </article>
      ))}
    </div>
  );
}
