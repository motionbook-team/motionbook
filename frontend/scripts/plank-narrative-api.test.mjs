import assert from "node:assert/strict";
import { after, test } from "node:test";
import { readFile } from "node:fs/promises";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: "custom",
  logLevel: "error",
});
after(() => vite.close());
const { plankNarrativeSource } = await vite.ssrLoadModule(
  "/src/services/plankNarrativeApi.js",
);
const { createNarrativeSession } = await vite.ssrLoadModule(
  "/src/services/plankNarrative.js",
);
const sample = Object.fromEntries(
  await Promise.all(
    ["result", "summary", "detail"].map(async (view) => [
      view,
      JSON.parse(
        await readFile(
          new URL(
            `./fixtures/plank-narrative/reference/${view}.json.fixture`,
            import.meta.url,
          ),
          "utf8",
        ),
      ),
    ]),
  ),
);

test("production transport uses existing cookie auth, encoded ID and abort signal for both views", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({ status: "ABSENT" }));
  });
  const signal = new AbortController().signal;
  for (const view of ["summary", "detail"])
    await plankNarrativeSource.read({
      analysisId: "a/b",
      view,
      signal,
      memberId: "not-authority",
    });
  assert.deepEqual(
    calls.map((x) => x.url),
    [
      "/api/analyses/a%2Fb/plank-narrative?view=summary",
      "/api/analyses/a%2Fb/plank-narrative?view=detail",
    ],
  );
  for (const { options } of calls) {
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.method, "GET");
    assert.equal(options.signal, signal);
    assert.equal(options.body, undefined);
  }
  assert.throws(() =>
    plankNarrativeSource.read({ analysisId: "x", view: "other" }),
  );
  assert.equal(calls.length, 2);
});

test("real API transport keeps detail lazy and validates the existing fixture identities", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    const view = new URL(url, "http://localhost").searchParams.get("view");
    return new Response(JSON.stringify(sample[view]));
  });
  const session = createNarrativeSession({
    result: sample.result,
    status: "COMPLETED",
    memberId: "member-a",
    source: plankNarrativeSource,
  });
  await session.start();
  assert.equal(calls.length, 1);
  assert.equal(session.getSnapshot().summary.status, "READY");
  assert.equal(session.getSnapshot().detail, null);
  await session.loadDetail();
  assert.equal(calls.length, 2);
  assert.equal(
    session.getSnapshot().detail.resultSha256,
    sample.summary.resultSha256,
  );
  session.dispose();
});

test("HTTP authentication failures leave the original result intact without fixture fallback", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("{}", { status: 403 }),
  );
  const before = structuredClone(sample.result);
  const session = createNarrativeSession({
    result: sample.result,
    status: "COMPLETED",
    memberId: "member-a",
    source: plankNarrativeSource,
  });
  await session.start();
  assert.equal(session.getSnapshot().summary.status, "NETWORK_ERROR");
  assert.equal(session.getSnapshot().detail, null);
  assert.deepEqual(sample.result, before);
  session.dispose();
});
