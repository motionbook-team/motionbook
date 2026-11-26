import { Link } from "react-router";
import ContentPoster from "./ContentPoster.jsx";
import ScrollingTitle from "./ScrollingTitle.jsx";
import { cardTilt } from "./cardTilt.js";
import styles from "./ReferenceCards.module.css";

const formatPrice = (price) =>
  Number(price) === 0 ? "무료" : Number(price).toLocaleString("ko-KR") + "원";

const formatDuration = (seconds) => {
  const n = Math.max(0, Math.round(Number(seconds) || 0));
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
};

export default function ReferenceCards({
  items,
  libraryStyle = false,
  carousel = false,
}) {
  return (
    <div
      className={`${styles.grid} ${libraryStyle ? styles.libraryGrid : ""} ${carousel ? styles.carouselGrid : ""}`}
    >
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
            onPointerMove={(event) => {
              if (
                !libraryStyle ||
                event.pointerType !== "mouse" ||
                window.matchMedia("(prefers-reduced-motion: reduce)").matches
              )
                return;
              const bounds = event.currentTarget.getBoundingClientRect();
              const tilt = cardTilt(
                event.clientX - bounds.left,
                event.clientY - bounds.top,
                bounds.width,
                bounds.height,
              );
              event.currentTarget.style.setProperty("--tilt-x", tilt.x + "deg");
              event.currentTarget.style.setProperty("--tilt-y", tilt.y + "deg");
              const horizontal = Math.max(
                -1,
                Math.min(
                  1,
                  ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
                ),
              );
              const vertical = Math.max(
                -1,
                Math.min(
                  1,
                  ((event.clientY - bounds.top) / bounds.height) * 2 - 1,
                ),
              );
              event.currentTarget.style.setProperty(
                "--shadow-x",
                (-horizontal * 9).toFixed(1) + "px",
              );
              event.currentTarget.style.setProperty(
                "--shadow-y",
                (16 - vertical * 5).toFixed(1) + "px",
              );
              event.currentTarget.style.setProperty(
                "--shadow-blur",
                (
                  19 +
                  Math.max(Math.abs(horizontal), Math.abs(vertical)) * 7
                ).toFixed(1) + "px",
              );
            }}
            onPointerLeave={(event) => {
              event.currentTarget.style.removeProperty("--tilt-x");
              event.currentTarget.style.removeProperty("--tilt-y");
              event.currentTarget.style.removeProperty("--shadow-x");
              event.currentTarget.style.removeProperty("--shadow-y");
              event.currentTarget.style.removeProperty("--shadow-blur");
            }}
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
                <ScrollingTitle
                  to={url}
                  title={item.title}
                  enabled={libraryStyle}
                />
              </h2>
              <p className={styles.expertName}>
                <span className={styles.expertLabel}>전문가</span>
                <span>
                  {item.expertName?.trim() ||
                    item.expertDisplayName?.trim() ||
                    "이름 미등록"}
                </span>
              </p>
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
                    : free
                      ? "무료"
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
