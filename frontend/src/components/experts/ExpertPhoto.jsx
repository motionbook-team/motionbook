import { useState } from "react";
import styles from "../../pages/ExpertsPage.module.css";

export default function ExpertPhoto({ name, url }) {
  const [failedUrl, setFailedUrl] = useState(null);
  return url && failedUrl !== url ? (
    <img
      src={url}
      alt={name + " 프로필 사진"}
      loading="lazy"
      onError={() => setFailedUrl(url)}
    />
  ) : (
    <div className={styles.avatarPlaceholder} aria-hidden="true">
      {[...name][0]}
    </div>
  );
}
