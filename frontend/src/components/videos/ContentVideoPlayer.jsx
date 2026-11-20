import { useState } from "react";

/** Adapt the player surface to the uploaded video's actual dimensions. */
export default function ContentVideoPlayer({
  src,
  videoKey,
  title,
  lockedMessage,
}) {
  const [metadata, setMetadata] = useState(null);
  const identity = `${videoKey ?? ""}:${src ?? ""}`;
  const ratio = metadata?.identity === identity ? metadata.ratio : null;
  const orientation = ratio != null && ratio < 1 ? "portrait" : "landscape";

  function updateDimensions(event) {
    const { videoWidth, videoHeight } = event.currentTarget;
    if (videoWidth > 0 && videoHeight > 0) {
      setMetadata({ identity, ratio: videoWidth / videoHeight });
    }
  }

  return (
    <div
      className="motion-player"
      data-orientation={orientation}
      style={ratio ? { "--video-ratio": ratio } : undefined}
    >
      {src ? (
        <video
          key={videoKey}
          controls
          playsInline
          preload="metadata"
          src={src}
          onLoadedMetadata={updateDimensions}
          aria-label={title}
        />
      ) : (
        <div className="motion-locked">
          <strong>영상 시청 안내</strong>
          <p>{lockedMessage || "이용 권한이 필요한 영상입니다."}</p>
        </div>
      )}
    </div>
  );
}
