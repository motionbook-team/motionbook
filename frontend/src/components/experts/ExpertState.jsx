import styles from "../videos/VideoState.module.css";

const variants = {
  empty: {
    eyebrow: "",
    title: "아직 등록된 전문가가 없어요",
    description: "전문가가 등록되면 이곳에서 바로 확인할 수 있어요.",
    action: "새로고침",
  },
  error: {
    eyebrow: "TEMPORARILY UNAVAILABLE",
    title: "전문가 목록을 불러오지 못했어요",
    description: "잠시 연결에 문제가 생겼어요. 다시 시도해 주세요.",
    action: "다시 시도",
  },
  "no-results": {
    eyebrow: "NO RESULTS",
    title: "검색 결과가 없어요",
    description: "다른 이름으로 검색해 보세요.",
    action: "전체 보기",
  },
};

export default function ExpertState({ type = "empty", onAction }) {
  const state = variants[type] ?? variants.empty;
  return (
    <section
      className={styles.state}
      role={type === "error" ? "alert" : "status"}
      aria-label={state.title}
    >
      <div className={styles.art} aria-hidden="true">
        <span className={styles.artOutline} />
        <span className={styles.artPlay}>
          {type === "error" ? "!" : type === "no-results" ? "?" : "●"}
        </span>
        <span className={styles.artAccent} />
      </div>
      {state.eyebrow && <span className={styles.eyebrow}>{state.eyebrow}</span>}
      <h3 className={styles.title}>{state.title}</h3>
      <p className={styles.description}>{state.description}</p>
      {onAction && (
        <button type="button" className={styles.action} onClick={onAction}>
          {state.action} <span aria-hidden="true">↗</span>
        </button>
      )}
    </section>
  );
}
