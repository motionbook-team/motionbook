import { Link } from "react-router";
import { referenceApi } from "../../services/references.js";
import { getThumbnail, videoThumbnailUrl } from "../../services/thumbnails.js";
import styles from "./ReferenceCards.module.css";

const formatPrice = (price) =>
  Number(price) === 0
    ? "\uBB34\uB8CC"
    : Number(price).toLocaleString("ko-KR") + "\uC6D0";
const formatDuration = (seconds) => {
  const n = Math.max(0, Math.round(Number(seconds) || 0));
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
};

export default function ReferenceCards({ items, libraryStyle = false }) {
  return (
    <div className={`${styles.grid} ${libraryStyle ? styles.libraryGrid : ""}`}>
      {items.map((item) => {
        const url = "/videos/" + item.referenceId;
        const free = item.accessMode
          ? item.accessMode === "FREE"
          : Number(item.priceKrw) === 0;
        const viewable = free || item.accessible === true;
        const thumbnail = getThumbnail(item.referenceId);
        return (
          <article key={item.referenceId} className={styles.card}>
            <div className={styles.poster}>
              {viewable ? (
                <video
                  src={referenceApi.publicVideoUrl(item.referenceId)}
                  preload="metadata"
                  muted
                  playsInline
                  tabIndex={-1}
                  aria-hidden="true"
                />
              ) : (
                <div className={styles.lockedPoster}>
                  {"\uC804\uBB38\uAC00 \uC601\uC0C1"}
                </div>
              )}
              <img
                src={thumbnail || videoThumbnailUrl(item.referenceId)}
                alt=""
                className={styles.customThumbnail}
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
              />
              {!libraryStyle && (
                <span className={styles.duration}>
                  {formatDuration(item.durationSeconds)}
                </span>
              )}
              <Link
                className={styles.posterOpen}
                to={url}
                aria-label={item.title + " \uC0C1\uC138 \uBCF4\uAE30"}
              />
            </div>
            <div className={styles.body}>
              {!libraryStyle && <span className={styles.category}>VIDEO</span>}
              <h2>
                <Link to={url}>{item.title}</Link>
              </h2>
              <div className={styles.meta}>
                {!libraryStyle && (
                  <>
                    <span>
                      {formatDuration(item.durationSeconds)} {"\uC601\uC0C1"}
                    </span>
                    <span>\u00b7</span>
                  </>
                )}
                <strong>
                  {item.accessMode === "PACKAGE_ONLY"
                    ? "패키지 전용"
                    : formatPrice(item.priceKrw)}
                </strong>
              </div>
              <Link className={styles.action} to={url}>
                {libraryStyle
                  ? "\uC601\uC0C1 \uBCF4\uAE30"
                  : "\uC0C1\uC138 \uBCF4\uAE30"}{" "}
                <span aria-hidden="true">
                  {libraryStyle ? "\u2192" : "\u2197"}
                </span>
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}
