// File-only UI preview. No listening server, API calls, uploads or analysis.
import { readFile, writeFile } from "node:fs/promises";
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
  const { ComparisonModeSelection } = await vite.ssrLoadModule(
    "/src/pages/ComparePage.jsx",
  );
  const { default: styles } = await vite.ssrLoadModule(
    "/src/pages/ComparePage.module.css",
  );
  const css = (
    await vite.transformRequest("/src/pages/ComparePage.module.css?direct")
  ).code;
  const global = (
    await Promise.all(
      ["index.css", "App.css"].map((name) =>
        readFile(new URL("../src/" + name, import.meta.url), "utf8"),
      ),
    )
  )
    .join("\n")
    .replace(/@import\s+url\([^)]*\)\s*;/g, "");
  const reference = { exerciseId: "PLANK" };
  const html = renderToStaticMarkup(
    createElement(ComparisonModeSelection, {
      reference,
      mode: "COMMON_COMPARISON",
      onChange() {},
    }),
  );
  const output = fileURLToPath(
    new URL("../../plank-submission-preview.html", import.meta.url),
  );
  await writeFile(
    output,
    `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MotionBook PLANK 분석 방식 선택 · Mock</title><style>${global}\n${css}\nmain{max-width:960px;margin:70px auto;padding:24px}select{font:inherit;padding:12px;border:1px solid var(--line);background:var(--white)}.dev{margin-top:24px;color:var(--muted)}</style></head><body><main><div class="eyeline">LIBRARY / ANALYSIS</div><h1>PLANK 분석 방식 선택</h1><p class="lead">기존 공통 비교 또는 점수 없는 관측형 정밀 분석을 선택합니다.</p><section class="${styles.panel}"><h2>내 운동 영상 · 분석 방식</h2>${html}<button type="button" class="button dark" disabled>공통 AI 비교 시작</button><p>실제 제출을 막은 독립 Mock 미리보기입니다.</p></section><p class="dev">기준 영상 이용권은 두 방식 모두 기존 서버에서 검사합니다. 이 파일은 API·DB에 연결하지 않습니다.</p></main><script>const select=document.getElementById('compare-mode');const hint=select.nextElementSibling;const button=document.querySelector('button');select.addEventListener('change',()=>{const precision=select.value==='PRECISION';hint.textContent=precision?'지속성·정렬·안정성·회복을 관측합니다. 종합 점수는 제공하지 않습니다.':'기준 영상과의 자세 유사성을 종합 점수와 기존 점수형 피드백으로 확인합니다.';button.textContent=precision?'PLANK 정밀 분석 시작':'공통 AI 비교 시작';});</script></body></html>`,
    "utf8",
  );
  console.log(output);
} finally {
  await vite.close();
}
