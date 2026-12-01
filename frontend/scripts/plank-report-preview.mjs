// Offline development preview only: no listener, API, router change or live data.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const vite = await createServer({
  root,
  configFile: false,
  oxc: { jsx: { runtime: "automatic" } },
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: "custom",
  logLevel: "error",
});
try {
  const { default: Report } = await vite.ssrLoadModule(
    "/src/components/analysis/PlankAnalysisReport.jsx",
  );
  const cases = [
    ["final/shared-storage", "기준 영상 포함"],
    ["final/user-only", "사용자 단독 분석"],
    ["final/unsuitable-reference", "기준 비교 보류"],
    ["final/observation-insufficient", "사용자 관측 부족"],
    ["analysis-failure", "분석 실패"],
  ];
  const testCases = process.argv.includes("--test-cases");
  const visibleCases = testCases ? cases : cases.slice(0, 1);
  const html = [];
  for (const [index, [name, label]] of visibleCases.entries()) {
    const result = JSON.parse(
      await readFile(
        path.join(root, "scripts/fixtures/plank-report", name + ".json"),
        "utf8",
      ),
    );
    html.push(
      `<article id="plank-case-${index}" class="previewPanel" ${testCases ? `role="tabpanel" aria-labelledby="plank-tab-${index}" tabindex="0"` : 'aria-label="PLANK 분석 보고서"'}${index === 0 ? "" : " hidden"}>${renderToStaticMarkup(createElement(Report, { result, status: result.jobStatus }))}</article>`,
    );
  }
  const css = [];
  for (const source of [
    "/src/pages/ReportPage.module.css",
    "/src/pages/SquatReport.module.css",
    "/src/components/analysis/PlankAnalysisReport.module.css",
  ]) {
    const transformed = await vite.transformRequest(source + "?direct");
    if (!transformed) throw new Error("Preview styles unavailable");
    css.push(transformed.code);
  }
  // Include the app's base tokens too (surface/control radii live in index.css).
  // Keep CSS order identical to main.jsx: index.css, then App.css.
  const global = (
    await Promise.all(
      ["src/index.css", "src/App.css"].map((file) =>
        readFile(path.join(root, file), "utf8"),
      ),
    )
  )
    .join("\n")
    .replace(/@import\s+url\([^)]*\)\s*;/g, "");
  const previewStyle = `
.previewPage { width:min(1320px,calc(100% - 88px)); margin:78px auto 130px; }
.previewHeading { height:auto; background:transparent; border:0; display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:16px; }
.previewHeading strong { font-size:14px; color:var(--forest); }
.previewHeading small { color:var(--extra-6); font-size:12px; }
.previewTabs { display:flex; gap:6px; padding:5px; border:1px solid var(--line); border-radius:10px; background:var(--extra-12); margin-bottom:24px; overflow-x:auto; margin-left:0; }
.previewTabs button { flex:1; white-space:nowrap; padding:11px 12px; border-radius:6px; font:inherit; font-size:13px; color:var(--forest); }
.previewTabs button[aria-selected="true"] { background:var(--forest); color:var(--white); font-weight:700; }
.previewTabs button:focus-visible,.previewPanel:focus-visible { outline:3px solid var(--clay); outline-offset:3px; }
.previewPanel[hidden] { display:none !important; }
.previewDev { margin-top:24px; border:1px solid var(--line); border-radius:var(--radius-surface); padding:16px; color:var(--extra-6); }
.previewDev > summary { cursor:pointer; font-size:13px; }
.previewDev .previewTabs { margin-top:16px; margin-bottom:0; }
@media(max-width:680px) { .previewPage { width:calc(100% - 36px); margin-top:55px; } .previewHeading { align-items:flex-start; flex-direction:column; gap:4px; } .previewTabs button { flex:none; } }
`;
  const navigation = `
const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
const panels = Array.from(document.querySelectorAll('[role="tabpanel"]'));
function activate(index, focus = false) {
  tabs.forEach((tab, position) => {
    const selected = position === index;
    tab.setAttribute('aria-selected', String(selected));
    tab.setAttribute('tabindex', selected ? '0' : '-1');
    panels[position].hidden = !selected;
  });
  if (focus) tabs[index].focus();
}
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => activate(index));
  tab.addEventListener('keydown', (event) => {
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : undefined;
    if (next !== undefined) { event.preventDefault(); activate(next, true); }
  });
});
`;
  const tabs = cases
    .map(
      ([, label], index) =>
        `<button type="button" role="tab" id="plank-tab-${index}" aria-controls="plank-case-${index}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}">${label}</button>`,
    )
    .join("");
  const output = path.resolve(
    root,
    testCases
      ? "../plank-report-test-preview.html"
      : "../plank-report-preview.html",
  );
  await writeFile(
    output,
    `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>MotionBook PLANK · 독립 Mock 미리보기</title><style>${global}\n${css.join("\n")}\n${previewStyle}</style></head><body><main class="previewPage"><header class="previewHeading"><strong>MotionBook · PLANK 보고서 미리보기</strong><small>실제 인계 샘플 · 서비스 API 미연결</small></header>${html.join("\n")}${testCases ? `<details class="previewDev"><summary>개발용 테스트 사례 · 기본: 기준 영상 포함</summary><nav class="previewTabs" role="tablist" aria-label="분석 사례 선택">${tabs}</nav></details>` : ""}</main>${testCases ? `<script>${navigation}</script>` : ""}</body></html>`,
    "utf8",
  );
  console.log(output);
  console.log(
    "Offline HTML generated. Native details/summary work without JavaScript; no server was started.",
  );
} finally {
  await vite.close();
}
