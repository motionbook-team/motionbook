import { useEffect, useState } from "react";

/**
 * Visual aid only: 2D shoulder, hip and ankle from the SAME uploaded video.
 * Line segments are not a validated biomechanical diagnosis.
 */
export default function HipAlignmentOverlay({ videoRef, trace }) {
  const [scene, setScene] = useState(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !Array.isArray(trace) || !trace.length) return undefined;

    const update = () => {
      const viewWidth = video.clientWidth;
      const viewHeight = video.clientHeight;
      const sourceWidth = video.videoWidth;
      const sourceHeight = video.videoHeight;
      if (!viewWidth || !viewHeight || !sourceWidth || !sourceHeight) {
        setScene(null);
        return;
      }

      const timestamp = video.currentTime;
      let closest = trace[0];
      for (const entry of trace) {
        if (
          Math.abs(entry.time - timestamp) < Math.abs(closest.time - timestamp)
        ) {
          closest = entry;
        }
      }
      if (Math.abs(closest.time - timestamp) > 0.55) {
        setScene(null);
        return;
      }
      const candidate = (closest.sides || [])
        .filter(
          (side) =>
            Array.isArray(side) &&
            side.length === 3 &&
            side.every(
              (point) =>
                Array.isArray(point) &&
                point.length === 3 &&
                point.every(Number.isFinite) &&
                point[2] >= 0.6,
            ),
        )
        .sort(
          (a, b) =>
            b.reduce((sum, p) => sum + p[2], 0) -
            a.reduce((sum, p) => sum + p[2], 0),
        )[0];

      if (!candidate) {
        setScene(null);
        return;
      }

      const fit = Math.min(viewWidth / sourceWidth, viewHeight / sourceHeight);
      const width = sourceWidth * fit;
      const height = sourceHeight * fit;
      const ox = (viewWidth - width) / 2;
      const oy = (viewHeight - height) / 2;
      const points = candidate.map(([x, y]) => [
        ((ox + x * width) / viewWidth) * 1000,
        ((oy + y * height) / viewHeight) * 1000,
      ]);
      setScene(points);
    };

    video.addEventListener("timeupdate", update);
    video.addEventListener("loadedmetadata", update);
    video.addEventListener("seeked", update);
    const resize =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    resize?.observe(video);
    update();

    return () => {
      video.removeEventListener("timeupdate", update);
      video.removeEventListener("loadedmetadata", update);
      video.removeEventListener("seeked", update);
      resize?.disconnect();
    };
  }, [videoRef, trace]);

  if (!scene) return null;
  const [shoulder, hip, ankle] = scene;
  return (
    <svg
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      aria-label="어깨·엉덩이·발목 관절 추적선"
      role="img"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        overflow: "visible",
      }}
    >
      <line
        x1={shoulder[0]}
        y1={shoulder[1]}
        x2={ankle[0]}
        y2={ankle[1]}
        stroke="#6dffbc"
        strokeWidth="4"
        strokeDasharray="13 9"
        opacity=".95"
      />
      <polyline
        points={[shoulder, hip, ankle].map((p) => p.join(",")).join(" ")}
        stroke="#ffbc68"
        fill="none"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      {[shoulder, ankle].map((point, index) => (
        <circle
          key={index}
          cx={point[0]}
          cy={point[1]}
          r="9"
          fill="#6dffbc"
          stroke="#10271e"
          strokeWidth="3"
        />
      ))}
      <circle
        cx={hip[0]}
        cy={hip[1]}
        r="13"
        fill="#ffbc68"
        stroke="#362218"
        strokeWidth="4"
      />
    </svg>
  );
}
