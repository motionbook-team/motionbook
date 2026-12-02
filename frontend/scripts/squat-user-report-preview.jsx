// Standalone fixture preview only; no production import or API requests.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import Report from "../src/components/analysis/SquatUserReport.jsx";
import { ReportStatusNotice } from "../src/pages/LiveAnalysisReport.jsx";
import completed from "./fixtures/squat-user-report/completed.json";

function Preview() {
  const [scenario, setScenario] = useState("completed");
  const unavailable = structuredClone(completed);
  unavailable.squatDetails.feedback.expertComparison = [];
  unavailable.feedback = unavailable.feedback.filter(
    (m) => !m.startsWith("전문가 비교 ·"),
  );
  return (
    <main className="previewPage">
      <label>
        테스트 사례{" "}
        <select
          aria-label="테스트 사례"
          value={scenario}
          onChange={(event) => setScenario(event.target.value)}
        >
          <option value="completed">기존 실제 분석 결과</option>
          <option value="unavailable">전문가 비교 정보 없음 (모의)</option>
          <option value="failed">분석 실패 (모의 상태)</option>
        </select>
      </label>
      <p>미리보기 전용 · 서비스 및 DB에 연결하지 않습니다.</p>
      {scenario === "failed" ? (
        <ReportStatusNotice statusInfo={{ status: "FAILED" }} />
      ) : (
        <Report result={scenario === "unavailable" ? unavailable : completed} />
      )}
    </main>
  );
}
createRoot(document.getElementById("root")).render(<Preview />);
