import ContentPoster from "./ContentPoster.jsx";
import styles from "./VideoManagePanel.module.css";

/** One management-row frame for either a video or a multi-video package. */
export default function ContentListCard({
  item,
  expertId,
  index = 0,
  expanded = false,
  onToggle,
  onPreview,
  children,
}) {
  const isPackage = Boolean(item.packageId);
  return (
    <article
      className={styles.videoCard}
      data-content-kind={isPackage ? "package" : "video"}
    >
      <ContentPoster
        item={item}
        ownerExpertId={expertId}
        className={styles.videoThumb}
        videoClassName={styles.contentVideoPreview}
        imageClassName={styles.customThumbnail}
      >
        <span className={styles.thumbIndex}>
          {String(index + 1).padStart(2, "0")}
        </span>
        {!isPackage && (
          <div className={styles.thumbAccent} aria-hidden="true" />
        )}
        {onPreview && (
          <button
            type="button"
            className={styles.thumbPlay}
            aria-label={item.title + " 미리보기"}
            onClick={onPreview}
          >
            <span aria-hidden="true">▶</span>
          </button>
        )}
      </ContentPoster>
      <div className={styles.videoBody}>{children}</div>
      {onToggle && (
        <button
          type="button"
          className={styles.contentExpandButton}
          onClick={onToggle}
          aria-label={
            expanded ? item.title + " 영상 접기" : item.title + " 영상 펼치기"
          }
          aria-expanded={expanded}
        >
          <svg className={styles.expandChevron} aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      )}
    </article>
  );
}
