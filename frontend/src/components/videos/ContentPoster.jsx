import { referenceApi } from "../../services/references.js";
import {
  getThumbnail,
  videoThumbnailUrl,
  packageThumbnailUrl,
} from "../../services/thumbnails.js";
import { getMockContentPresentation } from "../../data/mockExpertPresentation.js";

/**
 * Shared media surface for single videos and packages.
 * An explicit cover always wins; otherwise the first playable video supplies
 * the preview frame. The existing green surface remains the final fallback.
 */
export default function ContentPoster({
  item,
  ownerExpertId,
  canPreview = true,
  className,
  videoClassName,
  imageClassName,
  children,
}) {
  const isPackage = Boolean(item.packageId);
  const videoId = isPackage ? item.videos?.[0]?.referenceId : item.referenceId;
  const mediaSrc = isPackage
    ? "/api/packages/" +
      encodeURIComponent(item.packageId) +
      "/videos/" +
      encodeURIComponent(videoId || "") +
      "/stream"
    : ownerExpertId
      ? referenceApi.previewUrl(videoId, ownerExpertId)
      : referenceApi.publicVideoUrl(videoId);
  const presentation = getMockContentPresentation(item);
  const coverSrc = isPackage
    ? presentation?.thumbnail || packageThumbnailUrl(item.packageId)
    : getThumbnail(videoId) ||
      presentation?.thumbnail ||
      videoThumbnailUrl(videoId);

  return (
    <div className={className}>
      {videoId && canPreview && !presentation && (
        <video
          className={videoClassName}
          src={mediaSrc}
          preload="metadata"
          muted
          playsInline
          tabIndex={-1}
          aria-hidden="true"
        />
      )}
      {videoId && (
        <img
          className={imageClassName}
          src={coverSrc}
          alt=""
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      )}
      {children}
    </div>
  );
}
