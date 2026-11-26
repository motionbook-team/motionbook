import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

// Isolate the provider's request handlers without a DOM dependency.
// These hooks retain state/refs across renders; effects and browser focus
// dispatch are outside this unit test. refresh() is the handler focus invokes.
const hooksId = "virtual:auth-request-test-hooks";
const hooksSource = `
let slots = [];
let cursor = 0;
export function reset() { slots = []; }
export function render(Provider) {
  cursor = 0;
  return Provider({ children: null }).props.value;
}
export function useState(initial) {
  const i = cursor++;
  if (!(i in slots)) slots[i] = initial;
  return [slots[i], value => {
    slots[i] = typeof value === "function" ? value(slots[i]) : value;
  }];
}
export function useRef(initial) {
  const i = cursor++;
  if (!(i in slots)) slots[i] = { current: initial };
  return slots[i];
}
export function useCallback(callback) { return callback; }
export function useEffect() {}
`;

const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
  plugins: [
    {
      name: "auth-request-test-hooks",
      enforce: "pre",
      resolveId(id) {
        if (id === hooksId) return "\0" + hooksId;
      },
      load(id) {
        if (id === "\0" + hooksId) return hooksSource;
      },
      transform(source, id) {
        if (
          id.replaceAll("\\", "/").endsWith("/src/context/AuthProvider.jsx")
        ) {
          return source.replace('from "react"', 'from "' + hooksId + '"');
        }
      },
    },
  ],
});

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const member = {
  memberId: "member-1",
  email: "member@example.com",
  role: "USER",
};
const unauthorized = Object.assign(new Error("Login required"), {
  status: 401,
});

try {
  const hooks = await vite.ssrLoadModule(hooksId);
  const { authApi } = await vite.ssrLoadModule("/src/services/auth.js");
  const { default: Provider } = await vite.ssrLoadModule(
    "/src/context/AuthProvider.jsx",
  );
  const originalApi = { ...authApi };
  function session(api = {}) {
    hooks.reset();
    Object.assign(authApi, {
      ...originalApi,
      me: async () => {
        throw unauthorized;
      },
      login: async () => member,
      logout: async () => null,
      ...api,
    });
    const actions = hooks.render(Provider);
    return { actions, state: () => hooks.render(Provider) };
  }

  await test("focus refresh cannot discard a successful login", async () => {
    const request = deferred();
    let reads = 0;
    const auth = session({
      login: () => request.promise,
      me: async () => {
        reads++;
        throw unauthorized;
      },
    });
    const login = auth.actions.login({});
    await auth.actions.refresh();
    request.resolve(member);
    await login;
    assert.deepEqual(auth.state().member, member);
    assert.equal(auth.state().loading, false);
    assert.equal(reads, 0);
  });

  await test("focus refresh cannot leave a member signed in after logout", async () => {
    const request = deferred();
    let reads = 0;
    const auth = session({
      logout: () => request.promise,
      me: async () => {
        reads++;
        return member;
      },
    });
    await auth.actions.login({});
    const logout = auth.actions.logout();
    await auth.actions.refresh();
    request.resolve(null);
    await logout;
    assert.equal(auth.state().member, null);
    assert.equal(reads, 0);
  });

  await test("a late pre-login 401 cannot clear the new member", async () => {
    const request = deferred();
    const auth = session({ me: () => request.promise });
    const refresh = auth.actions.refresh();
    await auth.actions.login({});
    request.reject(unauthorized);
    await refresh;
    assert.deepEqual(auth.state().member, member);
    assert.equal(auth.state().notice, "");
  });

  await test("a late pre-logout response cannot restore the old member", async () => {
    const request = deferred();
    const auth = session({ me: () => request.promise });
    await auth.actions.login({});
    const refresh = auth.actions.refresh();
    await auth.actions.logout();
    request.resolve(member);
    await refresh;
    assert.equal(auth.state().member, null);
  });

  await test("failed login releases the refresh guard and propagates the error", async () => {
    const request = deferred();
    let reads = 0;
    const auth = session({
      login: () => request.promise,
      me: async () => {
        reads++;
        return member;
      },
    });
    const login = auth.actions.login({});
    await auth.actions.refresh();
    request.reject(unauthorized);
    await assert.rejects(login, (error) => error === unauthorized);
    assert.equal(auth.state().member, null);
    await auth.actions.refresh();
    assert.equal(reads, 1);
    assert.deepEqual(auth.state().member, member);
  });

  await test("failed logout preserves the member and permits a later refresh", async () => {
    const failure = new Error("Connection failed");
    const updated = { ...member, role: "EXPERT" };
    const auth = session({
      logout: async () => {
        throw failure;
      },
      me: async () => updated,
    });
    await auth.actions.login({});
    await assert.rejects(auth.actions.logout(), (error) => error === failure);
    assert.deepEqual(auth.state().member, member);
    await auth.actions.refresh();
    assert.deepEqual(auth.state().member, updated);
  });

  await test("an older auth request cannot release a newer request's refresh guard", async () => {
    const signingIn = deferred(),
      signingOut = deferred();
    let reads = 0;
    const auth = session({
      login: () => signingIn.promise,
      logout: () => signingOut.promise,
      me: async () => {
        reads++;
        return member;
      },
    });
    const login = auth.actions.login({});
    const logout = auth.actions.logout();
    signingIn.resolve(member);
    await login;
    await auth.actions.refresh();
    assert.equal(reads, 0);
    signingOut.resolve(null);
    await logout;
    assert.equal(auth.state().member, null);
    await auth.actions.refresh();
    assert.equal(reads, 1);
  });
} finally {
  await vite.close();
}
