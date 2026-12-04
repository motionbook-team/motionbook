import assert from "node:assert/strict";
import { after, test } from "node:test";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false,
  oxc: { jsx: { runtime: "automatic" } },
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: "custom",
});
after(() => vite.close());
const { fetchAnalysisHistory } = await vite.ssrLoadModule(
  "/src/services/analysisHistory.js",
);
const { analysisApi } = await vite.ssrLoadModule("/src/services/analyses.js");
const { AnalysisHistoryView } = await vite.ssrLoadModule(
  "/src/components/analysis/AnalysisHistorySection.jsx",
);
const item = {
  analysisId: "00000000-0000-4000-8000-000000000011",
  exerciseId: "SQUAT",
  analysisMode: "PRECISION",
  status: "COMPLETED",
  createdAt: "2026-11-20T12:00:00Z",
  finishedAt: "2026-11-20T12:00:20Z",
  score: 83.7797955,
};
const page = (items = [item], extra = {}) => ({
  items,
  page: 0,
  size: 20,
  hasMore: false,
  ...extra,
});
const render = (props) =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(AnalysisHistoryView, props),
    ),
  );

test("mine uses page contract and session credentials, never a client member ID", async (t) => {
  const calls = [];
  const payload = page();
  const before = JSON.stringify(payload);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    return Response.json(payload);
  });
  const signal = new AbortController().signal;
  assert.deepEqual(await fetchAnalysisHistory(0, 20, { signal }), payload);
  assert.equal(calls[0].url, "/api/analyses?page=0&size=20");
  assert.equal(calls[0].options.method, "GET");
  assert.equal(calls[0].options.credentials, "same-origin");
  assert.equal(calls[0].options.signal, signal);
  await analysisApi.mine({ page: 0, size: 20, memberId: "another-member" });
  assert.equal(calls[1].url, calls[0].url);
  assert.equal(JSON.stringify(payload), before);
});

test("API failures and invalid pages do not fall back to demo records", async (t) => {
  for (const status of [401, 403, 500]) {
    t.mock.method(globalThis, "fetch", async () =>
      Response.json({ message: "failure" }, { status }),
    );
    await assert.rejects(fetchAnalysisHistory(), { status });
  }
  for (const payload of [
    [],
    null,
    page([{ ...item, analysisMode: "MODEL_INFERENCE" }]),
    page([{ ...item, score: undefined }]),
    page([{ ...item, score: 101 }]),
    page([{ ...item, createdAt: "invalid" }]),
    page([], { page: 1 }),
  ]) {
    t.mock.method(globalThis, "fetch", async () => Response.json(payload));
    await assert.rejects(fetchAnalysisHistory(), /응답을 확인/);
  }
});

test("all agreed statuses render and only completed saved results link to report", () => {
  const statuses = [
    "QUEUED",
    "EXTRACTING",
    "COMPARING",
    "COMPLETED",
    "FAILED",
    "NOT_COMPARABLE",
  ];
  const records = statuses.map((status, index) => ({
    ...item,
    analysisId: `00000000-0000-4000-8000-00000000000${index}`,
    status,
    score: status === "COMPLETED" ? 83.7797955 : null,
  }));
  const before = JSON.stringify(records);
  const html = render({ data: page(records) });
  for (const text of [
    "분석 대기",
    "관절 추출",
    "유사도 계산",
    "분석 완료",
    "분석 오류",
    "비교 불가",
    "84점",
    "점수 없음",
  ])
    assert.ok(html.includes(text), text);
  assert.equal((html.match(/href="\/report\?analysisId=/g) || []).length, 1);
  assert.ok(html.includes("analysisId=00000000-0000-4000-8000-000000000003"));
  assert.equal(JSON.stringify(records), before);
  const noScore = render({ data: page([{ ...item, score: null }]) });
  assert.ok(noScore.includes("점수 없음"));
  assert.doesNotMatch(noScore, /결과 보기|NaN점|0점/);
});

test("empty, loading and HTTP errors are explicit and retry remains available", () => {
  assert.match(render({ loading: true }), /role="status"/);
  const empty = render({ data: page([]) });
  assert.match(empty, /아직 기록된 운동이 없습니다/);
  assert.doesNotMatch(empty, /시연용|82점/);
  for (const status of [401, 403, 500]) {
    const html = render({
      error: { status, message: "internal-private-error" },
    });
    assert.match(html, /role="alert"/);
    assert.match(html, /다시 조회/);
    assert.doesNotMatch(html, /internal-private-error|시연용/);
    if (status === 401) assert.match(html, /href="\/login"/);
  }
  let retried = 0;
  const tree = AnalysisHistoryView({
    error: { status: 500 },
    onRetry: () => {
      retried++;
    },
  });
  tree.props.children.find((child) => child?.type === "button").props.onClick();
  assert.equal(retried, 1);
});

test("pagination follows hasMore and missing exercise remains unassigned", () => {
  const first = render({
    data: page([{ ...item, exerciseId: null }], { hasMore: true }),
  });
  assert.match(first, /운동 미지정/);
  assert.match(first, /<button[^>]*disabled[^>]*>이전/);
  assert.doesNotMatch(first, /<button[^>]*disabled[^>]*>다음/);
  const last = render({ data: page([], { page: 1 }) });
  assert.match(last, /2페이지/);
  assert.match(last, /<button[^>]*disabled[^>]*>다음/);
});

test(
  "renders the actual PostgreSQL response including restored legacy squat history",
  { skip: !process.env.MOTIONBOOK_HISTORY_RESPONSE_FILE },
  async (t) => {
    const payload = JSON.parse(
      await readFile(process.env.MOTIONBOOK_HISTORY_RESPONSE_FILE, "utf8"),
    );
    t.mock.method(globalThis, "fetch", async () => Response.json(payload));
    const data = await fetchAnalysisHistory();
    const html = render({ data });
    assert.equal(data.items.length, 3);
    assert.equal(data.items[0].analysisMode, "PRECISION");
    assert.equal(data.items[1].score, null);
    assert.equal(data.items[1].finishedAt, null);
    assert.equal(data.items[2].exerciseId, "SQUAT");
    assert.equal(data.items[2].analysisMode, "COMMON_COMPARISON");
    assert.equal(data.items[2].score, 72);
    assert.match(html, /점수 없음/);
    assert.match(html, /스쿼트/);
    assert.match(html, /84점/);
    assert.match(html, /72점/);
    assert.ok(html.includes("/report?analysisId=" + data.items[0].analysisId));
    assert.ok(html.includes("/report?analysisId=" + data.items[2].analysisId));
    assert.doesNotMatch(html, /같은 기준 영상으로 다시 분석/);
    assert.doesNotMatch(html, /시연용|demo-squat/);
  },
);
