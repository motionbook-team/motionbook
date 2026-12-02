import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const [examples, playwrightDirectory, chrome] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(playwrightDirectory);
const base = process.env.MOTIONBOOK_E2E_FRONT || "http://127.0.0.1:55174";
const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
});

async function openFixture(name, pending = false) {
  const fixture = (view) =>
    JSON.parse(readFileSync(join(examples, name, view + ".json"), "utf8"));
  const { analysisId, jobStatus, ...rest } = fixture("result");
  const summary = fixture("summary");
  const detail = fixture("detail");
  const page = await browser.newPage();
  if (pending) {
    // Accelerate only the one-second browser polling. There is no analysis worker in this fixture test.
    await page.addInitScript(() => {
      const original = window.setTimeout.bind(window);
      window.setTimeout = (callback, delay, ...args) =>
        original(callback, delay === 1000 ? 5 : delay, ...args);
    });
  }
  await page.route("**/api/**", async (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    const analysis = `/api/analyses/${analysisId}`;
    let json = [];
    if (pathname === "/api/auth/me") {
      json = {
        memberId: "00000000-0000-4000-8000-000000000101",
        email: "fixture@example.invalid",
        role: "USER",
        nickname: "시연 회원",
      };
    } else if (pathname === `${analysis}/result`) {
      json = { analysisId, ...rest };
    } else if (pathname === `${analysis}/status`) {
      json = { analysisId, status: jobStatus };
    } else if (pathname === `${analysis}/plank-narrative`) {
      json =
        searchParams.get("view") === "detail"
          ? detail
          : pending
            ? { status: "PENDING" }
            : summary;
    }
    await route.fulfill({ json });
  });
  await page.goto(`${base}/#/report?analysisId=${analysisId}`);
  const narrative = page.getByRole("region", { name: "PLANK 수행 설명" });
  await narrative.waitFor();
  return {
    page,
    narrative,
    summary,
    detail,
    finish: () => {
      pending = false;
    },
  };
}

try {
  for (const name of [
    "completed",
    "reference",
    "reference-withheld",
    "not-comparable",
    "response-only",
  ]) {
    const { page, narrative, summary, detail } = await openFixture(name);
    await narrative.getByRole("button", { name: "상세 근거 보기" }).click();
    await narrative.getByRole("heading", { name: "설명 상세 근거" }).waitFor();
    const text = await narrative.innerText();
    if (summary.summary.overview.ko)
      assert.ok(text.includes(summary.summary.overview.ko));
    if (name === "not-comparable")
      assert.ok(!text.includes("대표 변화는 일부 관측"));
    if (name === "response-only")
      assert.match(text, /결과에서 확인할 수 있는 내용만/);
    if (name === "reference-withheld")
      assert.match(text, /전문가 영상은 제공됐으나.*비교를 보류/);
    if (name === "completed")
      assert.match(text, /비교할 전문가 영상이 제공되지 않았습니다/);
    if (name === "reference")
      assert.match(text, /개인 초기|처음 자세|초기 자세/);
    for (const [axis, list] of Object.entries(summary.summary.axisPlacements)) {
      const label = {
        continuity: "지속성",
        alignment: "정렬",
        stability: "안정성",
        recovery: "회복",
      }[axis];
      if (list.length)
        assert.equal(
          await narrative
            .getByRole("heading", { name: label, exact: true })
            .count(),
          1,
        );
    }
    const ids = await narrative
      .locator("li[id]")
      .evaluateAll((elements) => elements.map((element) => element.id));
    assert.equal(ids.length, new Set(ids).size);
    const range = detail.detail.explanations.find(
      ({ timeRange, evidenceIds }) =>
        evidenceIds.length &&
        Number.isFinite(timeRange.startSeconds) &&
        timeRange.endSeconds > timeRange.startSeconds,
    )?.timeRange;
    if (range)
      assert.ok(
        text.includes(
          `영상 ${range.startSeconds.toFixed(2)}~${range.endSeconds.toFixed(2)}초`,
        ),
      );
    assert.equal(
      await narrative.getByRole("button", { name: /영상으로 이동/ }).count(),
      0,
    );
    console.log(`${name}: existing report and evidence view verified`);
    await page.close();
  }
  const { page, narrative, finish } = await openFixture("completed", true);
  const retry = narrative.getByRole("button", { name: "수행 설명 다시 확인" });
  await retry.waitFor();
  assert.match(await narrative.innerText(), /기존 분석 결과는 계속 볼 수/);
  finish();
  await retry.click();
  await narrative.getByRole("button", { name: "상세 근거 보기" }).waitFor();
  assert.equal(await retry.count(), 0);
  await page.close();
  console.log(
    "pending: bounded polling preserves the report and supports retry",
  );
} finally {
  await browser.close();
}
