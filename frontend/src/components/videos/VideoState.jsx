import styles from "./VideoState.module.css";

const variants = {
  empty: {
    eyebrow: "",
    title: "아직 등록된 영상이 없어요",
    description: "",
    action: "새로고침",
  },
  error: {
    eyebrow: "TEMPORARILY UNAVAILABLE",
    title: "영상을 불러오지 못했어요",
    description: "잠시 연결에 문제가 생겼어요. 다시 시도해 주세요.",
    action: "다시 시도",
  },
  "no-results": {
    eyebrow: "NO RESULTS",
    title: "조건에 맞는 영상이 없어요",
    description: "검색어나 필터를 바꾸면 다른 영상을 발견할 수 있어요.",
    action: "전체 보기",
  },
};

export default function VideoState({
  type = "empty",
  onAction,
  compact = false,
}) {
  const state = variants[type] ?? variants.empty;
  return (
    <section
      className={`${styles.state} ${compact ? styles.compact : ""}`}
      role={type === "error" ? "alert" : "status"}
      aria-label={state.title}
    >
      <div className={styles.art} aria-hidden="true">
        <span className={styles.artOutline} />
        <span className={styles.artPlay}>
          {type === "error" ? "!" : type === "no-results" ? "⌕" : "▶"}
        </span>
        <span className={styles.artAccent} />
      </div>
      {state.eyebrow && <span className={styles.eyebrow}>{state.eyebrow}</span>}
      <h3 className={styles.title}>{state.title}</h3>
      {state.description && (
        <p className={styles.description}>{state.description}</p>
      )}
      {onAction && (
        <button type="button" className={styles.action} onClick={onAction}>
          {state.action}
          <span aria-hidden="true">↗</span>
        </button>
      )}
    </section>
  );
}
