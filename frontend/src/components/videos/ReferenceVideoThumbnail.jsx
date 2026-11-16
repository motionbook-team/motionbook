import { useEffect, useState } from "react";
import { referenceApi } from "../../services/references.js";

const frameCache = new Map();

export default function ReferenceVideoThumbnail({
  referenceId,
  videoUrl,
  alt = "기준 영상 썸네일",
  emptyText = "기준 영상 없음",
}) {
  const source =
    videoUrl || (referenceId ? referenceApi.publicVideoUrl(referenceId) : "");
  const [frame, setFrame] = useState(() =>
    source ? frameCache.get(source) || "" : "",
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!source || frameCache.has(source)) return;

    const video = document.createElement("video");
    let active = true;
    let captured = false;
    let seeking = false;
    let timeout;
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;

    function capture() {
      if (
        !active ||
        captured ||
        !video.videoWidth ||
        !video.videoHeight ||
        video.readyState < 2
      )
        return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 320;
        canvas.height = 180;
        const context = canvas.getContext("2d");
        if (!context) return;
        const scale = Math.max(
          canvas.width / video.videoWidth,
          canvas.height / video.videoHeight,
        );
        const width = video.videoWidth * scale;
        const height = video.videoHeight * scale;
        context.drawImage(
          video,
          (canvas.width - width) / 2,
          (canvas.height - height) / 2,
          width,
          height,
        );
        const jpeg = canvas.toDataURL("image/jpeg", 0.8);
        captured = true;
        clearTimeout(timeout);
        frameCache.set(source, jpeg);
        if (active) setFrame(jpeg);
      } catch {
        // 비디오 디코딩이 불가능하면 원본 영상 대신 빈 썸네일 안내를 유지합니다.
      }
    }

    function onMetadata() {
      const duration = video.duration;
      if (Number.isFinite(duration) && duration > 0.8) {
        try {
          seeking = true;
          video.currentTime = Math.min(1, duration * 0.2);
        } catch {
          seeking = false;
        }
      }
    }

    function onData() {
      if (!seeking) capture();
    }

    function onError() {
      if (active) setFailed(true);
    }

    video.addEventListener("error", onError);
    video.addEventListener("loadedmetadata", onMetadata);
    video.addEventListener("loadeddata", onData);
    video.addEventListener("seeked", capture);
    video.src = source;
    video.load();
    timeout = setTimeout(() => {
      if (active && !captured) setFailed(true);
    }, 8000);

    return () => {
      active = false;
      clearTimeout(timeout);
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [source]);

  return frame ? (
    <img src={frame} alt={alt} />
  ) : (
    <span className="studio-thumbnail-placeholder">
      {source ? (failed ? "썸네일 없음" : "썸네일 준비 중") : emptyText}
    </span>
  );
}
