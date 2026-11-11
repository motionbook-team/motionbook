import { useEffect, useState } from "react";
import { referenceApi } from "../../services/references.js";
import { getThumbnail } from "../../services/thumbnails.js";
import styles from "./ReferenceCards.module.css";

function priceText(value) {
  const price = Number(value);
  return price === 0 ? "무료" : `${price.toLocaleString("ko-KR")}원`;
}

function durationText(value) {
  const seconds = Math.max(0, Math.round(Number(value) || 0));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function ReferenceCards({ items }) {
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    if (!preview) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [preview]);

  return (
    <>
      <div className={styles.grid}>
        {items.map((item) => {
          const free = Number(item.priceKrw) === 0;
          return (
            <article key={item.referenceId} className={styles.card}>
              <div className={styles.poster}>
                {getThumbnail(item.referenceId) && <img src={getThumbnail(item.referenceId)} alt="" className={styles.customThumbnail} />}
                {free ? (
                  <video
                    src={referenceApi.publicVideoUrl(item.referenceId)}
                    preload="metadata"
                    playsInline
                    muted
                    tabIndex={-1}
                    aria-hidden="true"
                  />
                ) : (
                  <div className={styles.lockedPoster} aria-hidden="true">
                    <span>전문가 영상</span>
                  </div>
                )}
                <span className={styles.duration}>{durationText(item.durationSeconds)}</span>
                {free && (
                  <button
                    type="button"
                    className={styles.posterPlay}
                    aria-label={`${item.title} 영상 보기`}
                    onClick={() => setPreview(item)}
                  >
                    ▶
                  </button>
                )}
              </div>
              <div className={styles.body}>
                <span className={styles.category}>VIDEO</span>
                <h2>{item.title}</h2>
                <div className={styles.meta}>
                  <span>{durationText(item.durationSeconds)} 영상</span>
                  <span aria-hidden="true">·</span>
                  <strong>{priceText(item.priceKrw)}</strong>
                </div>
                {free ? (
                  <button type="button" className={styles.action} onClick={() => setPreview(item)}>
                    영상 보기 <span aria-hidden="true">↗</span>
                  </button>
                ) : (
                  <div className={styles.unavailable} aria-label="유료 영상, 이용 준비 중">
                    유료 이용 준비 중
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {preview && (
        <div
          className={styles.backdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreview(null);
          }}
        >
          <section className={styles.modal} role="dialog" aria-modal="true" aria-label={preview.title}>
            <div className={styles.modalHeader}>
              <div>
                <span>VIDEO</span>
                <h2>{preview.title}</h2>
              </div>
              <button type="button" onClick={() => setPreview(null)} aria-label="영상 닫기">
                ×
              </button>
            </div>
            <video
              key={preview.referenceId}
              src={referenceApi.publicVideoUrl(preview.referenceId)}
              controls
              autoPlay
              playsInline
              preload="metadata"
            />
            <div className={styles.modalFooter}>
              <span>{durationText(preview.durationSeconds)}</span>
              <span>{priceText(preview.priceKrw)}</span>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
