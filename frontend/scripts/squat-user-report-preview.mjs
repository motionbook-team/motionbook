// Offline Mock-only preview. No service listener, routing or real API access.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const destination = path.resolve(root, "../.logs/squat-user-report-preview");
const built = await build({
  root,
  configFile: false,
  // Vite library mode preserves process.env by default; this standalone browser
  // bundle must resolve React's environment checks without a Node global.
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [react()],
  logLevel: "error",
  build: {
    write: false,
    minify: true,
    lib: {
      entry: path.join(root, "scripts/squat-user-report-preview.jsx"),
      name: "SquatUserReportPreview",
      formats: ["iife"],
    },
  },
});
const outputs = (Array.isArray(built) ? built : [built]).flatMap(
  (x) => x.output,
);
const js = outputs
  .filter((x) => x.type === "chunk")
  .map((x) => x.code)
  .join("\n");
const css = outputs
  .filter((x) => x.type === "asset" && x.fileName.endsWith(".css"))
  .map((x) => x.source)
  .join("\n");
const global = (
  await Promise.all(
    ["src/index.css", "src/App.css"].map((f) =>
      readFile(path.join(root, f), "utf8"),
    ),
  )
)
  .join("\n")
  .replace(/@import\s+url\([^)]*\)\s*;/g, "");
await mkdir(destination, { recursive: true });
const output = path.join(destination, "index.html");
await writeFile(
  output,
  `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'"><title>MotionBook 스쿼트 사용자 보고서 · Mock 전용</title><style>${global}\n${css}\n.previewPage{width:min(1320px,calc(100% - 48px));margin:48px auto 100px}.previewControls{display:flex;flex-wrap:wrap;gap:14px;align-items:center;border:1px solid var(--line);border-radius:8px;padding:16px;margin-bottom:36px}.previewControls strong{width:100%;color:var(--forest)}.previewControls label{display:flex;gap:8px;align-items:center}.previewControls select,.previewControls button{font:inherit;padding:8px;border:1px solid var(--line);border-radius:6px}@media(max-width:680px){.previewPage{width:calc(100% - 32px);margin-top:20px}}</style></head><body><div id="root"></div><script>${js.replaceAll("</script", "<\\/script")}</script></body></html>`,
  "utf8",
);
console.log(output);
