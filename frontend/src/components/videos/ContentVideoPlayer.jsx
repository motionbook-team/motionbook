/** The same 16:9 video player surface is used for every content detail page. */
export default function ContentVideoPlayer({
  src,
  videoKey,
  title,
  lockedMessage,
}) {
  return (
    <div className="motion-player">
      {src ? (
        <video
          key={videoKey}
          controls
          playsInline
          preload="metadata"
          src={src}
          aria-label={title}
        />
      ) : (
        <div className="motion-locked">
          <strong>영상 시청 안내</strong>
          <p>{lockedMessage || "콘텐츠를 이용할 수 없습니다."}</p>
        </div>
      )}
    </div>
  );
}
