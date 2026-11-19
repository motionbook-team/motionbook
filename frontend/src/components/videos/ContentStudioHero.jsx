import { useEffect, useState } from "react";
import { useAuth } from "../../context/authContext.js";
import { referenceApi } from "../../services/references.js";
import { commerceApi } from "../../services/commerce.js";
import styles from "./VideoManagePanel.module.css";
import { getContentCounts } from "../../services/contentCounts.js";

export default function ContentStudioHero() {
  const { member } = useAuth();
  const [videos, setVideos] = useState([]);
  const [packages, setPackages] = useState([]);

  useEffect(() => {
    if (!member?.memberId) return undefined;
    let active = true;
    function fetchSummary() {
      referenceApi
        .mine(member.memberId)
        .then((data) => {
          if (active) setVideos(data);
        })
        .catch(() => {});
      commerceApi
        .mine()
        .then((data) => {
          if (active) setPackages(data);
        })
        .catch(() => {});
    }
    fetchSummary();
    const timer = window.setInterval(fetchSummary, 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [member?.memberId]);

  const { contentCount, pendingCount, totalVideos } = getContentCounts(
    videos,
    packages,
  );

  return (
    <header className={styles.hero}>
      <div className={styles.heroText}>
        <div className={styles.eyebrow}>
          <span className={styles.spark} /> EXPERT WORKSPACE{" "}
          <span className={styles.heroSlash}>/</span> CONTENTS
        </div>
        <h1>
          콘텐츠 스튜디오<span className={styles.titleDot}>.</span>
        </h1>
        <p>영상을 등록하고 콘텐츠를 한곳에서 진행하세요.</p>
      </div>
      <div className={styles.heroMetrics} aria-label="콘텐츠 현황">
        <div>
          <span>전체 컨텐츠</span>
          <strong>{contentCount.toString().padStart(2, "0")}</strong>
          <small>등록된 콘텐츠</small>
        </div>
        <div>
          <span>동작 분석 중</span>
          <strong>{pendingCount.toString().padStart(2, "0")}</strong>
          <small>분석 준비 중</small>
        </div>
        <div>
          <span>등록 완료</span>
          <strong>{totalVideos.toString().padStart(2, "0")}</strong>
          <small>등록된 전체 영상</small>
        </div>
      </div>
      <span className={styles.heroMark} aria-hidden="true">
        M.
      </span>
    </header>
  );
}
