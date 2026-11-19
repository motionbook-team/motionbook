import { Link } from "react-router";
import ContentPoster from "./ContentPoster.jsx";
import styles from "./ReferenceCards.module.css";

const formatPrice = (price) =>
  Number(price) === 0 ? "무료" : Number(price).toLocaleString("ko-KR") + "원";

const formatDuration = (seconds) => {
  const n = Math.max(0, Math.round(Number(seconds) || 0));
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
};

export default function ReferenceCards({ items, libraryStyle = false }) {
  return (
    <div className={`${styles.grid} ${libraryStyle ? styles.libraryGrid : ""}`}>
      {items.map((item) => {
        const isPackage = Boolean(item.packageId);
        const url = isPackage
          ? "/packages/" + item.packageId
          : "/videos/" + item.referenceId;
        const free = isPackage
          ? Number(item.priceKrw) === 0
          : item.accessMode
            ? item.accessMode === "FREE"
            : Number(item.priceKrw) === 0;
        const viewable = free || item.accessible === true;
        return (
          <article
            key={isPackage ? item.packageId : item.referenceId}
            className={styles.card}
          >
            <ContentPoster
              item={item}
              canPreview={viewable}
              className={styles.poster}
              imageClassName={styles.customThumbnail}
            >
              {!libraryStyle && !isPackage && (
                <span className={styles.duration}>
                  {formatDuration(item.durationSeconds)}
                </span>
              )}
              <Link
                className={styles.posterOpen}
                to={url}
                aria-label={item.title + " ?? ??"}
              />
            </ContentPoster>
            <div className={styles.body}>
              <span className={styles.category}>
                {isPackage ? "PACKAGE" : "VIDEO"}
              </span>
              <h2>
                <Link to={url}>{item.title}</Link>
              </h2>
              <div className={styles.meta}>
                {!libraryStyle && (
                  <>
                    <span>
                      {isPackage
                        ? `${item.videos.length}개 영상`
                        : formatDuration(item.durationSeconds) + " 영상"}
                    </span>
                    <span>·</span>
                  </>
                )}
                <strong>
                  {!isPackage && item.accessMode === "PACKAGE_ONLY"
                    ? "패키지 전용"
                    : formatPrice(item.priceKrw)}
                </strong>
              </div>
              <Link className={styles.action} to={url}>
                {isPackage
                  ? "패키지 보기"
                  : libraryStyle
                    ? "영상 보기"
                    : "상세 보기"}{" "}
                <span aria-hidden="true">{libraryStyle ? "→" : "↗"}</span>
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}
