import { useEffect, useRef, useState } from "react";
import {
  availablePlankArtifacts,
  fetchPlankArtifact,
} from "../../services/plankArtifacts.js";

const labels = {
  SETS: "구간 자료",
  REFERENCE_DEFINITIONS: "기준 자료",
  EVENT_CANDIDATES: "변화 관측 자료",
  SUPPORT_TIMELINE: "수행 과정 자료",
  FEATURE_TIMELINE: "자세 관측 자료",
  ANNOTATED_VIDEO: "분석 영상",
  FEATURE_TIMESERIES: "변화 그래프",
};
export default function PlankReportArtifacts({ analysisId, artifacts }) {
  const [state, setState] = useState({ error: "", busy: false });
  const active = useRef(null);
  useEffect(() => {
    setState({ error: "", busy: false });
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [analysisId]);
  const items = availablePlankArtifacts(artifacts);
  if (!items.length) return null;
  async function download(key) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setState({ error: "", busy: true });
    try {
      const blob = await fetchPlankArtifact(analysisId, key, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `plank-${key.toLowerCase()}.${key === "ANNOTATED_VIDEO" ? "mp4" : key === "FEATURE_TIMESERIES" ? "png" : "csv"}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setState({ error: "", busy: false });
    } catch (error) {
      if (!controller.signal.aborted)
        setState({ error: error.message, busy: false });
    } finally {
      if (active.current === controller) active.current = null;
    }
  }
  return (
    <details>
      <summary>분석 근거 내려받기</summary>
      <p>
        서버에 등록된 자료만 제공합니다. 영상이나 그래프가 제공되지 않을 수
        있습니다.
      </p>
      {items.map((item) => (
        <button
          className="button light"
          type="button"
          key={item.key}
          disabled={state.busy}
          onClick={() => download(item.key)}
        >
          {labels[item.key]}
        </button>
      ))}
      {state.error && <p role="alert">{state.error}</p>}
    </details>
  );
}
