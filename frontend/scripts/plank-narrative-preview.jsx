// Test-only browser entry. Never imported by the application or production routes.
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import Report from "../src/components/analysis/PlankAnalysisReport.jsx";
import result0 from "./fixtures/plank-narrative/completed/result.json.fixture?raw";
import summary0 from "./fixtures/plank-narrative/completed/summary.json.fixture?raw";
import detail0 from "./fixtures/plank-narrative/completed/detail.json.fixture?raw";
import result1 from "./fixtures/plank-narrative/reference/result.json.fixture?raw";
import summary1 from "./fixtures/plank-narrative/reference/summary.json.fixture?raw";
import detail1 from "./fixtures/plank-narrative/reference/detail.json.fixture?raw";
import result2 from "./fixtures/plank-narrative/reference-withheld/result.json.fixture?raw";
import summary2 from "./fixtures/plank-narrative/reference-withheld/summary.json.fixture?raw";
import detail2 from "./fixtures/plank-narrative/reference-withheld/detail.json.fixture?raw";
import result3 from "./fixtures/plank-narrative/not-comparable/result.json.fixture?raw";
import summary3 from "./fixtures/plank-narrative/not-comparable/summary.json.fixture?raw";
import detail3 from "./fixtures/plank-narrative/not-comparable/detail.json.fixture?raw";
import result4 from "./fixtures/plank-narrative/response-only/result.json.fixture?raw";
import summary4 from "./fixtures/plank-narrative/response-only/summary.json.fixture?raw";
import detail4 from "./fixtures/plank-narrative/response-only/detail.json.fixture?raw";
const cases = {
  completed: {
    result: JSON.parse(result0),
    summary: JSON.parse(summary0),
    detail: JSON.parse(detail0),
  },
  reference: {
    result: JSON.parse(result1),
    summary: JSON.parse(summary1),
    detail: JSON.parse(detail1),
  },
  "reference-withheld": {
    result: JSON.parse(result2),
    summary: JSON.parse(summary2),
    detail: JSON.parse(detail2),
  },
  "not-comparable": {
    result: JSON.parse(result3),
    summary: JSON.parse(summary3),
    detail: JSON.parse(detail3),
  },
  "response-only": {
    result: JSON.parse(result4),
    summary: JSON.parse(summary4),
    detail: JSON.parse(detail4),
  },
};

function Preview() {
  const [name, setName] = useState("reference");
  const [mode, setMode] = useState("READY");
  const [memberId, setMemberId] = useState("mock-member-a");
  const sample = cases[name];
  const source = useMemo(
    () => ({
      async read({ view, signal }) {
        if (signal.aborted) throw new DOMException("Aborted", "AbortError");
        if (mode === "NETWORK_ERROR")
          throw new Error("Simulated offline state");
        if (["PENDING", "ABSENT", "FAILED"].includes(mode))
          return { status: mode };
        return sample[view];
      },
    }),
    [sample, mode],
  );
  const { jobStatus, ...result } = sample.result;
  return (
    <main className="previewPage">
      <aside className="previewControls" aria-label="개발용 Mock 제어">
        <strong>개발용 Mock 미리보기 · 실제 서비스 분석 결과가 아닙니다</strong>
        <label>
          사례{" "}
          <select
            aria-label="미리보기 사례"
            value={name}
            onChange={(event) => setName(event.target.value)}
          >
            {Object.keys(cases).map((key) => (
              <option key={key}>{key}</option>
            ))}
          </select>
        </label>
        <label>
          설명 상태{" "}
          <select
            aria-label="모의 설명 상태"
            value={mode}
            onChange={(event) => setMode(event.target.value)}
          >
            {["READY", "PENDING", "ABSENT", "FAILED", "NETWORK_ERROR"].map(
              (key) => (
                <option key={key}>{key}</option>
              ),
            )}
          </select>
        </label>
        <button
          type="button"
          onClick={() =>
            setMemberId((id) =>
              id === "mock-member-a" ? "mock-member-b" : "mock-member-a",
            )
          }
        >
          모의 회원 전환
        </button>
      </aside>
      <Report
        result={result}
        status={jobStatus}
        memberId={memberId}
        narrativeSource={source}
      />
    </main>
  );
}
createRoot(document.getElementById("root")).render(<Preview />);
