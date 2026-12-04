import { useState } from "react";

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
    <img src="/default-avatar.svg" alt="" loading="lazy" />
  );
}
