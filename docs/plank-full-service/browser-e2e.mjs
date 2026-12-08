import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import { readFileSync, writeFileSync, copyFileSync, renameSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const [out, playwright, chrome, docker, video, insufficient, reference, mode] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(playwright);
const base = process.env.MOTIONBOOK_E2E_FRONT || "http://127.0.0.1:55174";
const internalBase = process.env.MOTIONBOOK_E2E_PLANK || "http://127.0.0.1:58770";
const evidenceRoot = process.env.MOTIONBOOK_E2E_EVIDENCE_ROOT || out;
mkdirSync(evidenceRoot, { recursive: true });
const headers = { "X-MotionBook-Auth": "1" };
const referenceId = "00000000-0000-4000-8000-000000000311";
const productId = "00000000-0000-4000-8000-000000000312";
const sellerId = "00000000-0000-4000-8000-000000000313";
const firmware = "plank-research-v1+sha256.7c0cb4be1457fc5f2954be7ebf4c83beebf9099f80b964037ec83525dff029ab";
const statePath = join(out, ".e2e-session-private.json");
const checks = {};
const hash = (s) => createHash("sha256").update(s).digest("hex");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function sql(query) {
  return execFileSync(docker, ["exec", "-i", "motionbook-plank-e2e-db", "psql", "-U", "postgres",
    "-d", "motionbook_plank_e2e", "-v", "ON_ERROR_STOP=1", "-Atq"], { input: query, encoding: "utf8" }).trim();
}
function mark(name, value) {
  checks[name] = value;
  writeFileSync(join(evidenceRoot, mode === "recheck" ? "restart-checks.json" : "browser-checks.json"),
    JSON.stringify(checks, null, 2));
  console.log(name, JSON.stringify(value));
}
function path(id, part) {
  return `${base}/api/analyses/${id}/${part}`;
}
async function expect(response, status, context) {
  if (response.status() !== status) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(`${context}: HTTP ${response.status()} expected ${status} (${payload.errorCode || payload.code || payload.message || ""})`);
  }
  return response;
}
async function createAccount(context) {
  const credentials = { email: `plank-e2e-${randomUUID()}@example.test`, password: randomUUID() };
  const response = await context.request.post(`${base}/api/auth/signup`, { headers, data: credentials });
  await expect(response, 201, "signup");
  return credentials;
}
async function login(page, credentials) {
  await page.goto(`${base}/#/login`);
  await page.locator('input[name="email"]').fill(credentials.email);
  await page.locator('input[name="password"]').fill(credentials.password);
  const [response] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/api/auth/login") && response.request().method() === "POST"),
    page.locator('form button[type="submit"]').click(),
  ]);
  assert.equal(response.status(), 200);
  return (await expect(await page.request.get(`${base}/api/auth/me`), 200, "session")).json();
}
async function submit(context, file, expected = 202) {
  const response = await context.request.post(`${base}/api/precision-analyses`, { headers,
    multipart: { referenceId, video: { name: "plank-e2e.mp4", mimeType: "video/mp4", buffer: readFileSync(file) } } });
  await expect(response, expected, "precision upload");
  return response.json().catch(() => ({}));
}
async function waitState(context, id, endpoint, wanted) {
  for (let attempt = 0; attempt < 230; attempt++) {
    const response = await expect(await context.request.get(path(id, endpoint)), 200, endpoint);
    const item = await response.json();
    if (wanted === item.status) return item;
    if (["FAILED", "NOT_COMPARABLE", "COMPLETED", "ABSENT"].includes(item.status)) {
      throw new Error(`${endpoint}: ${item.status} ${item.errorCode || ""}`);
    }
    await sleep(650);
  }
  throw new Error(`${endpoint}: timed out waiting for ${wanted}`);
}
async function report(page, context, id, wanted, screenshot) {
  const job = await waitState(context, id, "status", wanted);
  const result = await (await expect(await context.request.get(path(id, "result")), 200, "result")).json();
  assert.equal(result.analysisMode, "PRECISION");
  assert.equal(result.resultKind, "OBSERVATION");
  assert.equal(result.score, null);
  assert.equal(result.algorithmVersion, firmware);
  const story = await waitState(context, id, "plank-narrative", "READY");
  assert.equal(story.algorithmVersion, firmware);
  await page.goto(`${base}/#/report?analysisId=${id}`);
  const section = page.getByRole("region", { name: "PLANK 수행 설명" });
  await section.getByRole("button", { name: "상세 근거 보기" }).waitFor();
  await section.getByRole("button", { name: "상세 근거 보기" }).click();
  await section.getByRole("heading", { name: "설명 상세 근거" }).waitFor();
  const detail = await (await expect(await context.request.get(path(id, "plank-narrative?view=detail")), 200, "detail")).json();
  assert.equal(detail.analysisId, id);
  assert.equal(detail.status, "READY");
  assert.equal(detail.resultSha256, story.resultSha256);
  assert.ok(detail.detail.preservedHolds);
  assert.equal(detail.userUploadId, undefined);
  await section.screenshot({ path: join(evidenceRoot, screenshot) });
  return { job: job.status, resultKind: result.resultKind, score: result.score, narrative: story.status,
    view: story.summary.mode, evidenceRefs: Object.keys(detail.detail.evidence).length };
}

async function verifyReapplication(browser) {
  const member = await browser.newContext();
  const memberPage = await member.newPage();
  const applicant = await login(memberPage, await createAccount(member));
  const admin = await browser.newContext();
  const adminPage = await admin.newPage();
  const adminCredentials = await createAccount(admin);
  const created = await login(adminPage, adminCredentials);
  assert.match(created.memberId, /^[0-9a-f-]{36}$/);
  sql(`UPDATE members SET role = 'ADMIN' WHERE member_id = '${created.memberId}'`);
  await admin.clearCookies();
  await adminPage.goto("about:blank");
  await login(adminPage, adminCredentials);
  const endpoint = `${base}/api/expert-applications`;
  const adminEndpoint = `${base}/api/admin/expert-applications`;
  const apply = async () => (await expect(await member.request.post(endpoint, { headers }), 201, "application")).json();
  const decide = async (id, operation, status) =>
    (await expect(await admin.request.post(`${adminEndpoint}/${id}/${operation}`, { headers }),
      status, operation)).json();
  const first = await apply();
  assert.equal((await decide(first.applicationId, "reject", 200)).status, "REJECTED");
  const rejectedSummary = await (await expect(await member.request.get(`${endpoint}/me`), 200, "rejected summary")).json();
  assert.equal(rejectedSummary.latestApplication.status, "REJECTED");
  await memberPage.goto(`${base}/#/mypage`);
  await memberPage.reload();
  await memberPage.getByText("재심사 신청 가능", { exact: true }).waitFor();
  const [resubmit] = await Promise.all([
    memberPage.waitForResponse((response) => response.url() === endpoint && response.request().method() === "POST"),
    memberPage.getByRole("button", { name: /재심사 신청/ }).click(),
  ]);
  const second = await (await expect(resubmit, 201, "member reapplication")).json();
  assert.equal(second.previousApplicationId, first.applicationId);
  assert.equal(second.reapplicationSource, "MEMBER");
  assert.equal(second.status, "PENDING");
  await decide(second.applicationId, "reject", 200);
  await expect(await member.request.post(`${adminEndpoint}/${second.applicationId}/reapply`, { headers }),
    403, "member cannot act as administrator");
  const third = await decide(second.applicationId, "reapply", 201);
  assert.equal(third.previousApplicationId, second.applicationId);
  assert.equal(third.reapplicationSource, "ADMIN");
  assert.equal(third.status, "PENDING");
  await decide(second.applicationId, "reapply", 409);
  const history = await (await expect(await member.request.get(`${endpoint}/me/history`), 200, "history")).json();
  assert.equal(history.items.find((item) => item.applicationId === first.applicationId).status, "REJECTED");
  assert.equal(history.items.find((item) => item.applicationId === second.applicationId).status, "REJECTED");
  assert.equal(history.items.find((item) => item.applicationId === third.applicationId).status, "PENDING");
  assert.match(applicant.memberId, /^[0-9a-f-]{36}$/);
  sql(`UPDATE members SET qualification_status='REVOKED', qualification_source='LEGACY_ROLE', qualification_application_status='APPROVED', qualification_granted_at=now(), qualification_updated_at=now() WHERE member_id='${applicant.memberId}' AND qualification_status IS NULL`);
  const revoked = await expect(await member.request.post(endpoint, { headers }), 409, "revoked application");
  assert.equal((await revoked.json()).code, "QUALIFICATION_REVOKED");
  mark("expertReapplication", { memberReapplication: 201, adminReReview: 201, memberAdminRoute: 403,
    repeatReReview: 409, revoked: 409, rejectedRecordsPreserved: true, myPageReapplyVisible: true });
}

const browser = await chromium.launch({ executablePath: chrome, headless: true });
try {
  const owner = await browser.newContext({ viewport: { width: 1366, height: 950 } });
  const page = await owner.newPage();
  if (mode === "reapplication") {
    await verifyReapplication(browser);
  } else if (mode === "read-saved") {
    const state = JSON.parse(readFileSync(statePath));
    assert.match(state.complete, /^[0-9a-f-]{36}$/);
    await login(page, state.credentials);
    const unavailable = sql(`SELECT analysis_id FROM analysis_jobs
      WHERE user_id = (SELECT user_id FROM analysis_jobs WHERE analysis_id = '${state.complete}')
        AND status = 'NOT_COMPARABLE' ORDER BY finished_at DESC LIMIT 1`);
    mark("completed", await report(page, owner, state.complete, "COMPLETED", "saved-completed.png"));
    if (unavailable) {
      assert.match(unavailable, /^[0-9a-f-]{36}$/);
      mark("not-comparable", await report(page, owner, unavailable, "NOT_COMPARABLE", "saved-not-comparable.png"));
    } else {
      mark("not-comparable", "This demo account has no saved NOT_COMPARABLE analysis");
    }
    await page.goto(`${base}/#/mypage`);
    await page.getByRole("heading", { name: "내 활동 요약" }).waitFor();
    await page.locator(`a[href*="analysisId=${state.complete}"]`).first().waitFor();
    await page.goto(`${base}/#/history?tab=growth`);
    await page.getByText("현재 조회 범위에 점수가 있는 완료 기록이 없습니다.").waitFor();
    mark("history", { myPageReport: true, motionDiaryScoreExcludesObservations: true });
  } else if (mode === "recheck") {
    const versions = sql("SELECT version FROM flyway_schema_history WHERE success AND version IS NOT NULL ORDER BY installed_rank");
    mark("flyway", versions.trim().split(/\s+/));
    const state = JSON.parse(readFileSync(statePath));
    await login(page, state.credentials);
    mark("restart", await report(page, owner, state.complete, "COMPLETED", "report-restarted.png"));
    const run = join(out, "uploads", "runs", state.complete);
    const terminal = readFileSync(join(run, "result.json"));
    const before = JSON.parse(readFileSync(join(out, "persisted-digests.json")));
    assert.equal(hash(terminal), before.terminalSha);
    assert.equal(hash(readFileSync(join(run, "performance-narrative-v1.json"))), before.narrativeSha);
    mark("restartHashes", { terminalUnchanged: true, explanationUnchanged: true });
    const detailRequest = (url) => url.pathname.endsWith("/plank-narrative") && url.searchParams.get("view") === "detail";
    await page.route(detailRequest, async (route) => {
      const response = await route.fetch();
      const detail = await response.json();
      await route.fulfill({ response, json: { ...detail, resultSha256: "unmatched-e2e-digest" } });
    });
    const section = page.getByRole("region", { name: "PLANK 수행 설명" });
    await section.getByRole("button", { name: "상세 근거 닫기" }).click();
    await section.getByRole("button", { name: "상세 근거 보기" }).click();
    await section.getByText("요약과 상세 근거가 달라졌습니다.", { exact: false }).waitFor();
    assert.equal(await section.getByRole("heading", { name: "설명 상세 근거" }).count(), 0);
    await page.unroute(detailRequest);
    mark("mismatchedDetail", "A controlled digest mismatch keeps detail out of the existing summary");
    const userUploadId = JSON.parse(terminal).plankDetails.provenance.userUploadId;
    const internal = await owner.request.post(`${internalBase}/internal/analyze/precision/plank/v1`, {
      headers: { "X-Plank-Internal-Key": readFileSync(join(out, ".internal-key"), "utf8") },
      data: { schemaVersion: 1, analysisId: state.complete, exerciseId: "PLANK", uploadId: userUploadId,
        userFile: { storageKey: `submissions/precision/${userUploadId}.mp4` } },
    });
    await expect(internal, 409, "existing analysis id");
    assert.equal((await internal.json()).error.code, "ANALYSIS_ID_ALREADY_USED");
    mark("duplicateAnalysisAfterRestart", 409);
    const evidencePath = join(run, "analysis", "references.csv");
    const evidence = readFileSync(evidencePath);
    try {
      writeFileSync(evidencePath, Buffer.concat([evidence, Buffer.from("\n")]));
      const fallback = await waitState(owner, state.complete, "plank-narrative", "RESPONSE_ONLY");
      assert.equal(fallback.evidenceLink.reason, "ARTIFACT_INTEGRITY_MISMATCH");
    } finally {
      writeFileSync(evidencePath, evidence);
    }
    await waitState(owner, state.complete, "plank-narrative", "READY");
    assert.equal(hash(readFileSync(join(run, "result.json"))), hash(terminal));
    mark("artifactTamper", { changedFile: "RESPONSE_ONLY", restored: "READY", terminalUnmodified: true });
  } else {
    const versions = sql("SELECT version FROM flyway_schema_history WHERE success AND version IS NOT NULL ORDER BY installed_rank");
    mark("flyway", versions.trim().split(/\s+/));
    copyFileSync(reference, join(out, "uploads", "references", referenceId + ".mp4"));
    sql(`INSERT INTO members(member_id,email,password_hash,role) VALUES
      ('${sellerId}','plank-fixture-seller@example.invalid','fixture-nonlogin','EXPERT') ON CONFLICT DO NOTHING;
      UPDATE members SET qualification_status='ACTIVE', qualification_source='LEGACY_ROLE', qualification_application_status='APPROVED', qualification_granted_at=now(), qualification_updated_at=now() WHERE member_id='${sellerId}' AND qualification_status IS NULL;
      INSERT INTO reference_videos(reference_id,expert_id,exercise_id,title,price_krw,processing_status,original_file_name,duration_seconds,access_mode,publication_status)
      VALUES ('${referenceId}','${sellerId}','PLANK','PLANK 시연 기준 영상',2500,'READY','plank-reference.mp4',8,'INDIVIDUAL','PUBLISHED') ON CONFLICT DO NOTHING;
      INSERT INTO products(product_id,sale_active) VALUES ('${productId}',true) ON CONFLICT DO NOTHING;
      INSERT INTO product_videos(product_id,reference_id) VALUES ('${productId}','${referenceId}') ON CONFLICT DO NOTHING;`);
    const credentials = await createAccount(owner);
    await login(page, credentials);
    await submit(owner, video, 403);
    const purchase = await owner.request.post(`${base}/api/purchases`, { headers, data: { productId } });
    await expect(purchase, 201, "virtual purchase");
    const complete = await submit(owner, video);
    const record = await report(page, owner, complete.analysisId, "COMPLETED", "report-completed.png");
    mark("completed", { ...record, purchaseBeforeAnalysis: 403, purchaseStatus: 201 });
    writeFileSync(statePath, JSON.stringify({ credentials, complete: complete.analysisId }));

    const analysisIds = [complete.analysisId];
    if (process.env.MOTIONBOOK_E2E_SKIP_INSUFFICIENT !== "1") {
      const noObservation = await submit(owner, insufficient);
      analysisIds.push(noObservation.analysisId);
      mark("not-comparable", await report(page, owner, noObservation.analysisId, "NOT_COMPARABLE", "report-not-comparable.png"));
    }
    mark("stored-results", sql(`SELECT j.status, j.result_result_kind, j.result_score IS NULL,
      j.result_algorithm_version = '${firmware}' FROM analysis_jobs j WHERE j.result_feedback_json IS NOT NULL
      AND j.analysis_id IN ('${analysisIds.join("','")}') ORDER BY j.status;`).split("\n"));
    const outsider = await browser.newContext();
    const outsiderPage = await outsider.newPage();
    await expect(await outsider.request.get(path(complete.analysisId, "plank-narrative")), 401, "anonymous");
    await login(outsiderPage, await createAccount(outsider));
    await expect(await outsider.request.get(path(complete.analysisId, "plank-narrative?view=detail")), 404, "other owner");
    await expect(await owner.request.get(path(complete.analysisId, "plank-narrative?view=..")), 400, "invalid view");
    await expect(await owner.request.get(path(complete.analysisId, "artifacts/performance-narrative-v1.json")), 404, "unlisted artifact");
    await expect(await owner.request.get(path(complete.analysisId, "artifacts/SETS")), 200, "existing allowed artifact");
    mark("authorization", { anonymous: 401, otherOwner: 404, unknownArtifact: 404, invalidView: 400, existingArtifact: 200 });

    await page.goto(`${base}/#/history`);
    await page.locator(`a[href*="analysisId=${complete.analysisId}"]`).first().waitFor();
    mark("history", "PLANK completed entry links to the report");
    await page.goto(`${base}/#/history?tab=growth`);
    await page.getByText("현재 조회 범위에 점수가 있는 완료 기록이 없습니다.").waitFor();
    mark("motionDiary", "Observation-only jobs are excluded from the score view");
    await page.goto(`${base}/#/mypage`);
    await page.getByRole("heading", { name: "내 활동 요약" }).waitFor();
    mark("mypage", "Activity overview loaded");

    const run = join(out, "uploads", "runs", complete.analysisId);
    const terminal = join(run, "result.json");
    const before = hash(readFileSync(terminal));
    const csv = join(run, "analysis", "references.csv");
    renameSync(csv, csv + ".control");
    try {
      const fallback = await waitState(owner, complete.analysisId, "plank-narrative", "RESPONSE_ONLY");
      assert.equal(fallback.evidenceLink.reason, "DETAIL_FILES_MISSING");
    } finally {
      renameSync(csv + ".control", csv);
    }
    await waitState(owner, complete.analysisId, "plank-narrative", "READY");
    assert.equal(hash(readFileSync(terminal)), before);
    mark("recoveryWithoutInference", { missingDetails: "RESPONSE_ONLY", restored: "READY", terminalUnmodified: true });
    renameSync(terminal, terminal + ".control");
    try {
      const absent = await (await expect(await owner.request.get(path(complete.analysisId, "plank-narrative")), 200, "missing explanation source")).json();
      assert.equal(absent.status, "ABSENT");
      await expect(await owner.request.get(path(complete.analysisId, "result")), 200, "existing result without narrative source");
      mark("legacyWithoutNarrative", { narrative: absent.status, report: 200 });
    } finally {
      renameSync(terminal + ".control", terminal);
    }
  }
} finally {
  await browser.close();
}
