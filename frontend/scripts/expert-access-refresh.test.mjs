import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const hooksId = "virtual:expert-access-hooks";
const hooks = `
let state = [];
let cursor = 0;
let effect;
let dependencies;
let cleanup;

export function render(hook, member) {
  cursor = 0;
  const value = hook(member);
  effect?.();
  effect = undefined;
  return value;
}

export function useState(initial) {
  const index = cursor++;
  if (!(index in state)) state[index] = initial;
  return [state[index], value => {
    state[index] = typeof value === "function" ? value(state[index]) : value;
  }];
}

export function useEffect(callback, nextDependencies) {
  if (nextDependencies.every((value, index) => value === dependencies?.[index])) return;
  dependencies = nextDependencies;
  effect = () => {
    cleanup?.();
    cleanup = callback();
  };
}
`;

test("same-member revalidation keeps access until the new decision settles", async () => {
  const vite = await createServer({
    server: { middlewareMode: true, ws: false },
    appType: "custom",
    logLevel: "error",
    plugins: [
      {
        name: "expert-access-test-hooks",
        enforce: "pre",
        resolveId(id) {
          if (id === hooksId) return "\0" + hooksId;
        },
        load(id) {
          if (id === "\0" + hooksId) return hooks;
        },
        transform(source, id) {
          if (id.replaceAll("\\", "/").endsWith("/useExpertAccess.js")) {
            return source.replace('from "react"', 'from "' + hooksId + '"');
          }
        },
      },
    ],
  });

  try {
    const { render } = await vite.ssrLoadModule(hooksId);
    const { authApi } = await vite.ssrLoadModule("/src/services/auth.js");
    const { default: useExpertAccess } = await vite.ssrLoadModule(
      "/src/components/members/useExpertAccess.js",
    );
    const checks = [];
    authApi.account = (role, { signal }) => {
      assert.equal(role, "expert");
      return new Promise((resolve, reject) => {
        checks.push({ signal, resolve, reject });
      });
    };
    const member = { memberId: "member-a", role: "USER" };
    const access = () => render(useExpertAccess, member);

    assert.equal(access().loading, true);
    checks[0].resolve(member);
    await Promise.resolve();
    assert.equal(access().allowed, true);

    const refreshed = { ...member };
    const revalidating = render(useExpertAccess, refreshed);
    assert.equal(revalidating.loading, false);
    assert.equal(revalidating.allowed, true);
    assert.equal(checks.length, 2);
    checks[1].reject({ status: 403 });
    await new Promise(setImmediate);
    const denied = render(useExpertAccess, refreshed);
    assert.equal(denied.allowed, false);
    assert.equal(denied.loading, false);

    const restored = { ...member };
    render(useExpertAccess, restored);
    checks[2].resolve(member);
    await Promise.resolve();
    assert.equal(render(useExpertAccess, restored).allowed, true);

    const other = { ...member, memberId: "member-b" };
    const waiting = render(useExpertAccess, other);
    assert.equal(waiting.allowed, false);
    assert.equal(waiting.loading, true);
    assert.equal(checks[2].signal.aborted, true);
    checks[3].reject({ status: 503 });
    await new Promise(setImmediate);
    assert.equal(render(useExpertAccess, other).allowed, false);
    assert.match(render(useExpertAccess, other).error, /다시 시도/);
  } finally {
    await vite.close();
  }
});
