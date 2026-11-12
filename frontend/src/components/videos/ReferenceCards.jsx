import { Link } from "react-router";
import { referenceApi } from "../../services/references.js";
import { getThumbnail } from "../../services/thumbnails.js";
import styles from "./ReferenceCards.module.css";

const formatPrice = (price) => Number(price) === 0 ? "무료" : Number(price).toLocaleString("ko-KR") + "원";
const formatDuration = (seconds) => {
  const n = Math.max(0, Math.round(Number(seconds) || 0));
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
};

export default function ReferenceCards({ items }) {
  return <div className={styles.grid}>
    {items.map((item) => {
      const url = "/videos/" + item.referenceId;
      const free = Number(item.priceKrw) === 0;
      const thumbnail = getThumbnail(item.referenceId);
      return <article key={item.referenceId} className={styles.card}>
        <div className={styles.poster}>
          {free ? <video src={referenceApi.publicVideoUrl(item.referenceId)} preload="metadata" muted playsInline tabIndex={-1} aria-hidden="true" /> :
            <div className={styles.lockedPoster}>전문가 영상</div>}
          {thumbnail && <img src={thumbnail} alt="" className={styles.customThumbnail} />}
          <span className={styles.duration}>{formatDuration(item.durationSeconds)}</span>
          <Link className={styles.posterOpen} to={url} aria-label={item.title + " 상세 보기"} />
        </div>
        <div className={styles.body}>
          <span className={styles.category}>VIDEO</span>
          <h2><Link to={url}>{item.title}</Link></h2>
          <div className={styles.meta}><span>{formatDuration(item.durationSeconds)} 영상</span><span>·</span><strong>{formatPrice(item.priceKrw)}</strong></div>
          <Link className={styles.action} to={url}>상세 보기 <span aria-hidden="true">↗</span></Link>
        </div>
      </article>;
    })}
  </div>;
}
