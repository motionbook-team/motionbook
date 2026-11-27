import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";
import { memberReturnPath } from "../src/pages/memberNavigation.js";
import { kakaoPaymentHashReturn } from "../src/services/kakaoPaymentReturn.js";

const uuid = "00000000-0000-4000-8000-000000000021";
const id = "virtual:kakaopay-hooks";
const source = `
let slots=[], cursor=0, effects=[], member={memberId:'buyer'}, search='';
export const routes=[];
export function reset(query='',signedIn=true){slots=[];cursor=0;effects=[];member=signedIn?{memberId:'buyer'}:null;search=query;routes.length=0;}
export function render(Component,props={}){cursor=0;return Component(props);}
export function useState(initial){const n=cursor++;if(!(n in slots))slots[n]=initial;return [slots[n],v=>{slots[n]=typeof v==='function'?v(slots[n]):v;}];}
export function useRef(initial){const n=cursor++;if(!(n in slots))slots[n]={current:initial};return slots[n];}
export function useEffect(effect){const n=cursor++;if(!(n in slots)){slots[n]=true;effects.push(effect);}}
export function useCallback(fn){return fn;}
export async function settle(){for(const effect of effects.splice(0))effect();await new Promise(resolve=>setImmediate(resolve));}
export function useAuth(){return {member,loading:false,expire(){}};}
export function useNavigate(){return (...args)=>routes.push(args);}
export function useLocation(){return {pathname:'/payments/kakaopay/${uuid}',search};}
export function useParams(){return {orderId:'${uuid}'};}
export function Link(){return null;}
`;
const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
  plugins: [
    {
      name: "kakaopay-component-hooks",
      enforce: "pre",
      resolveId(value) {
        if (value === id) return "\0" + id;
      },
      load(value) {
        if (value === "\0" + id) return source;
      },
      transform(code, path) {
        if (
          /\/(KakaoPayButton\.jsx|KakaoPaymentPage\.jsx|useLoginReturn\.js)$/.test(
            path.replaceAll("\\", "/"),
          )
        )
          return code.replace(
            /from "(?:react|react-router|(?:\.\.\/)+context\/authContext\.js)"/g,
            `from "${id}"`,
          );
      },
    },
  ],
});
after(() => vite.close());
const hooks = await vite.ssrLoadModule(id);
const { default: Button } = await vite.ssrLoadModule(
  "/src/components/videos/KakaoPayButton.jsx",
);
const { default: Page } = await vite.ssrLoadModule(
  "/src/pages/KakaoPaymentPage.jsx",
);
const { kakaoPaymentApi: api } = await vite.ssrLoadModule(
  "/src/services/kakaoPayments.js",
);
const { purchaseApi } = await vite.ssrLoadModule("/src/services/purchases.js");
function nodes(root) {
  if (Array.isArray(root)) return root.flatMap(nodes);
  if (!root || typeof root !== "object") return [];
  return [root, ...nodes(root.props?.children)];
}
function text(root) {
  if (Array.isArray(root)) return root.map(text).join("");
  if (root == null || typeof root === "boolean") return "";
  return typeof root === "object" ? text(root.props?.children) : String(root);
}

test("payment API forwards identity cookies and mutation headers without accepting a client amount", async () => {
  const originalFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, request) => {
    seen.push({ url, request });
    return Response.json({ orderId: uuid });
  };
  try {
    await api.ready("product", "SINGLE");
    await api.approve(uuid, uuid, "fixture-token", true);
    await api.get(uuid);
    await api.reconcile(uuid);
    await api.abandon(uuid, uuid);
    assert.deepEqual(JSON.parse(seen[0].request.body), {
      productId: "product",
      productType: "SINGLE",
    });
    assert.ok(seen[0].url.endsWith("/payments/kakaopay/orders"));
    assert.equal(JSON.parse(seen[1].request.body).initialOnly, true);
    for (const { request } of seen) {
      assert.equal(request.credentials, "same-origin");
      assert.equal(request.headers.Authorization, undefined);
      if (request.method !== "GET")
        assert.equal(request.headers["X-MotionBook-Auth"], "1");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("test payment button is hidden without settings and both product types use server quotes", async () => {
  const realWindow = globalThis.window;
  const redirected = [];
  globalThis.window = { location: { assign: (url) => redirected.push(url) } };
  try {
    hooks.reset();
    api.config = async () => ({ enabled: false });
    hooks.render(Button);
    await hooks.settle();
    assert.equal(hooks.render(Button), null);
    for (const pack of [false, true]) {
      hooks.reset();
      let reads = 0,
        starts = 0;
      api.config = async () => ({ enabled: true });
      purchaseApi.product = async (reference) => {
        reads++;
        assert.equal(reference, "reference");
        return { productId: "single" };
      };
      api.ready = async (product, type) => {
        starts++;
        assert.equal(product, pack ? "package" : "single");
        assert.equal(type, pack ? "PACKAGE" : "SINGLE");
        return {
          status: "READY",
          redirectUrl: "https://online-pay.kakao.com/test",
        };
      };
      const props = pack
        ? { packageId: "package" }
        : { referenceId: "reference" };
      hooks.render(Button, props);
      await hooks.settle();
      const button = nodes(hooks.render(Button, props)).find(
        (n) => n.type === "button",
      );
      await Promise.all([button.props.onClick(), button.props.onClick()]);
      assert.equal(starts, 1);
      assert.equal(reads, pack ? 0 : 1);
    }
    assert.equal(redirected.length, 2);
  } finally {
    globalThis.window = realWindow;
  }
});

test("callback approves only success and fail/cancel do not grant access", async () => {
  api.get = async () => ({
    status: "READY",
    recoveryReason: "INITIAL_APPROVAL_AVAILABLE",
    amountKrw: 9998,
  });
  for (const result of ["success", "fail", "cancel"]) {
    const query =
      `?state=${uuid}&result=${result}` +
      (result === "success" ? "&pg_token=fixture-token" : "");
    hooks.reset(query);
    let approvals = 0,
      abandons = 0;
    api.approve = async (order, state, token, initialOnly) => {
      assert.equal(initialOnly, true);
      approvals++;
      assert.equal(order, uuid);
      assert.equal(state, uuid);
      assert.equal(token, "fixture-token");
      return { status: "COMPLETED", amountKrw: 9998 };
    };
    api.abandon = async () => {
      abandons++;
      return { status: "FAILED", amountKrw: 9998 };
    };
    hooks.render(Page);
    await hooks.settle();
    const view = hooks.render(Page);
    assert.equal(approvals, result === "success" ? 1 : 0);
    assert.equal(abandons, result === "success" ? 0 : 1);
    assert.match(
      text(view),
      result === "success" ? /구매 완료/ : /결제가 완료되지/,
    );
  }
});

test("uncertain payment and refund states can be reconciled without a second approval", async () => {
  hooks.reset();
  let reconciles = 0;
  api.get = async () => ({
    status: "RECOVERY_REQUIRED",
    amountKrw: 9998,
    recoveryReason: "UNCERTAIN",
  });
  api.reconcile = async () => {
    reconciles++;
    return { status: "CANCELED", amountKrw: 9998 };
  };
  hooks.render(Page);
  await hooks.settle();
  const view = hooks.render(Page);
  assert.match(text(view), /추가 결제를 진행하지/);
  await nodes(view)
    .find((n) => n.type === "button")
    .props.onClick();
  assert.equal(reconciles, 1);
  assert.match(text(hooks.render(Page)), /전액 취소 완료/);
});

test("payment callback login returns accept only the fixed route and expected parameters", () => {
  const path = `/payments/kakaopay/${uuid}`;
  const query = `state=${uuid}&result=success&pg_token=fixture-token`;
  assert.equal(memberReturnPath(path), path);
  assert.equal(memberReturnPath(path + "?" + query), path + "?" + query);
  for (const candidate of [
    path + "?" + query + "&next=https://example.com",
    path + "?" + query + "&pg_token=other",
    "https://example.com" + path,
    path + `?state=bad&result=cancel`,
  ])
    assert.equal(memberReturnPath(candidate), "/account");
});

test("ordinary success, fail and cancel callbacks enter HashRouter without losing parameters", () => {
  for (const result of ["success", "fail", "cancel"]) {
    const query = new URLSearchParams({ state: uuid, result });
    if (result === "success")
      query.set("pg_token", "opaque+token/with=encoding");
    const incoming = new URL(
      `http://127.0.0.1:5182/payments/kakaopay/${uuid}?${query}`,
    );
    const normalized = kakaoPaymentHashReturn(incoming);
    const url = new URL(normalized, incoming.origin);
    assert.equal(url.pathname, "/");
    assert.equal(url.search, "");
    const route = url.hash.slice(1);
    assert.equal(route.split("?")[0], `/payments/kakaopay/${uuid}`);
    assert.equal(memberReturnPath(route), route); // The same route survives a login round-trip.
    const params = new URLSearchParams(route.split("?")[1]);
    assert.equal(params.get("state"), uuid);
    assert.equal(params.get("result"), result);
    assert.equal(
      params.get("pg_token"),
      result === "success" ? "opaque+token/with=encoding" : null,
    );
    assert.equal(kakaoPaymentHashReturn(url), null); // Reloading never rewrites an existing hash.
  }
});

test("callback normalization never rewrites other routes, conflicting hashes or malformed returns", () => {
  for (const url of [
    "http://127.0.0.1:5182/library",
    `http://127.0.0.1:5182/payments/kakaopay/${uuid}?state=${uuid}&result=success`,
    `http://127.0.0.1:5182/payments/kakaopay/${uuid}?state=${uuid}&result=cancel&next=https://example.com`,
    `http://127.0.0.1:5182/payments/kakaopay/${uuid}?state=${uuid}&result=cancel&state=${uuid}`,
    `http://127.0.0.1:5182/payments/kakaopay/${uuid}?state=${uuid}&result=cancel#/library`,
  ])
    assert.equal(kakaoPaymentHashReturn(new URL(url)), null);
});

test("normalized callbacks deliver the same opaque token and order on repeated returns", async () => {
  const incoming = new URL(
    `http://127.0.0.1:5182/payments/kakaopay/${uuid}?state=${uuid}&result=success&pg_token=opaque%2Btoken%2Fwith%3Dencoding`,
  );
  const route = kakaoPaymentHashReturn(incoming).slice(2);
  const query = route.slice(route.indexOf("?"));
  let approvals = 0;
  let current = {
    status: "READY",
    recoveryReason: "INITIAL_APPROVAL_AVAILABLE",
    amountKrw: 1000,
  };
  api.get = async () => current;
  api.approve = async (order, state, token) => {
    approvals++;
    assert.equal(order, uuid);
    assert.equal(state, uuid);
    assert.equal(token, "opaque+token/with=encoding");
    current = { status: "COMPLETED", amountKrw: 1000 };
    return current;
  };
  for (let repeat = 0; repeat < 2; repeat++) {
    hooks.reset(query);
    hooks.render(Page);
    await hooks.settle();
    assert.match(text(hooks.render(Page)), /구매 완료/);
  }
  assert.equal(approvals, 1); // Revisiting a completed callback must not approve again.
});

test("recovery stop retains callback identity and explains missing or expired tokens", async () => {
  hooks.reset(`?state=${uuid}&result=success`);
  let stopped = 0;
  api.get = async () => ({
    status: "RECOVERY_REQUIRED",
    amountKrw: 1000,
    recoveryReason: "UNCERTAIN",
  });
  api.abandon = async (order, state) => {
    assert.equal(order, uuid);
    assert.equal(state, uuid);
    stopped++;
    return {
      status: "RECOVERY_REQUIRED",
      amountKrw: 1000,
      recoveryReason: "STOP_REQUESTED",
    };
  };
  hooks.render(Page);
  await hooks.settle();
  const view = hooks.render(Page);
  assert.match(text(view), /pg_token 유실·만료/);
  assert.match(text(view), /승인 결과가 불확실/);
  await nodes(view)
    .find((n) => n.type === "button" && text(n).includes("중단 확인"))
    .props.onClick();
  assert.equal(stopped, 1);
  assert.match(text(hooks.render(Page)), /운영자에게 문의/);
  assert.equal(text(hooks.render(Page)).includes("pg_token 유실·만료"), false);
  hooks.reset();
  hooks.render(Page);
  await hooks.settle();
  assert.equal(
    nodes(hooks.render(Page)).some(
      (n) => n.type === "button" && text(n).includes("중단 확인"),
    ),
    false,
  );
});

test("only server-proven unsent orders offer retry with the original callback token", async () => {
  api.config = async () => ({ enabled: true });
  for (const allowed of [false, true]) {
    hooks.reset(`?state=${uuid}&pg_token=fixture-token`);
    api.get = async () => ({
      status: "RECOVERY_REQUIRED",
      amountKrw: 1000,
      approvalRetryable: allowed,
    });
    let attempts = 0;
    api.approve = async (id, state, token) => {
      assert.equal(id, uuid);
      assert.equal(state, uuid);
      assert.equal(token, "fixture-token");
      attempts++;
      return { status: "COMPLETED", amountKrw: 1000 };
    };
    hooks.render(Page);
    await hooks.settle();
    const retry = nodes(hooks.render(Page)).find(
      (n) => n.type === "button" && text(n).includes("미전송 승인"),
    );
    assert.equal(Boolean(retry), allowed);
    if (retry) {
      await retry.props.onClick();
      assert.equal(attempts, 1);
    }
  }
});

test("server recovery reasons are distinct and disabled settings always hide retry", async () => {
  const messages = {
    RETRY_AVAILABLE: /전송되지/,
    EXPIRED: /유효시간이 지났/,
    ATTEMPTS_EXHAUSTED: /횟수를 모두/,
    UNCERTAIN: /결과가 불확실/,
    UNCERTAIN_EXPIRED: /지연 처리/,
    STOP_REQUESTED: /중단 요청이 접수/,
  };
  for (const [reason, expected] of Object.entries(messages)) {
    hooks.reset(`?state=${uuid}&pg_token=fixture-token`);
    api.config = async () => ({ enabled: false });
    api.get = async () => ({
      status: "RECOVERY_REQUIRED",
      amountKrw: 1000,
      approvalRetryable: true,
      recoveryReason: reason,
    });
    hooks.render(Page);
    await hooks.settle();
    const view = hooks.render(Page);
    assert.match(text(view), expected);
    assert.match(text(view), /설정이 비활성화/);
    assert.equal(
      nodes(view).some(
        (n) => n.type === "button" && text(n).includes("미전송 승인"),
      ),
      false,
    );
  }
});

test("success callback revisits never automatically retry unsent, stopped or terminal orders", async () => {
  for (const reason of [
    "RETRY_AVAILABLE",
    "STOP_REQUESTED",
    "COMPENSATION_PENDING",
    "REFUND_PENDING",
    null,
  ]) {
    let approvals = 0;
    api.get = async () => ({
      status: reason === null ? "COMPLETED" : "RECOVERY_REQUIRED",
      amountKrw: 1000,
      recoveryReason: reason,
      approvalRetryable: reason === "RETRY_AVAILABLE",
    });
    api.approve = async () => {
      approvals++;
      return { status: "COMPLETED", amountKrw: 1000 };
    };
    for (let visit = 0; visit < 3; visit++) {
      hooks.reset(`?state=${uuid}&result=success&pg_token=fixture-token`);
      api.config = async () => ({ enabled: true });
      hooks.render(Page);
      await hooks.settle();
      assert.equal(approvals, 0);
      if (reason === "RETRY_AVAILABLE" && visit === 2) {
        const button = nodes(hooks.render(Page)).find(
          (n) => n.type === "button" && text(n).includes("미전송 승인"),
        );
        await Promise.all([button.props.onClick(), button.props.onClick()]);
        assert.equal(approvals, 1);
      }
    }
  }
});
test("refund and compensation guidance follow server purpose without a pre-purchase stop button", async () => {
  for (const [reason, pattern, purchaseId] of [
    ["REFUND_PENDING", /구매 확정 후 환불/, uuid],
    ["REFUNDED", /환불이 확정/, uuid],
    ["COMPENSATION_PENDING", /보상 취소 결과/, null],
    ["COMPENSATED", /보상 취소가 완료/, null],
    ["STOP_REQUESTED", /중단 요청이 접수/, null],
    ["STOPPED", /결제 중단이 확인/, null],
  ]) {
    hooks.reset(`?state=${uuid}`);
    api.get = async () => ({
      status: ["REFUNDED", "COMPENSATED", "STOPPED"].includes(reason)
        ? "CANCELED"
        : "RECOVERY_REQUIRED",
      amountKrw: 1000,
      recoveryReason: reason,
      purchaseId,
    });
    hooks.render(Page);
    await hooks.settle();
    const view = hooks.render(Page);
    assert.match(text(view), pattern);
    assert.equal(
      nodes(view).some(
        (n) => n.type === "button" && text(n).includes("중단 확인"),
      ),
      false,
    );
  }
});

test("purpose guidance appears once and token advice is limited to approval recovery reasons", async () => {
  for (const reason of [
    "RETRY_AVAILABLE",
    "EXPIRED",
    "ATTEMPTS_EXHAUSTED",
    "UNCERTAIN",
    "UNCERTAIN_EXPIRED",
    "STOP_REQUESTED",
    "STOPPED",
    "REFUND_PENDING",
    "REFUNDED",
    "COMPENSATION_PENDING",
    "COMPENSATED",
    "CANCELLATION_PENDING",
    "CANCELLATION_COMPLETE",
    "IN_PROGRESS",
    null,
  ]) {
    hooks.reset();
    api.config = async () => ({ enabled: true });
    api.get = async () => ({
      status: "RECOVERY_REQUIRED",
      amountKrw: 1000,
      recoveryReason: reason,
    });
    hooks.render(Page);
    await hooks.settle();
    const view = hooks.render(Page);
    const paragraphs = nodes(view)
      .filter((n) => n.type === "p")
      .map(text)
      .filter(Boolean);
    assert.equal(
      new Set(paragraphs).size,
      paragraphs.length,
      `Duplicate paragraph for ${reason}`,
    );
    assert.equal(
      text(view).includes("pg_token 유실·만료"),
      [
        "RETRY_AVAILABLE",
        "EXPIRED",
        "ATTEMPTS_EXHAUSTED",
        "UNCERTAIN",
        "UNCERTAIN_EXPIRED",
      ].includes(reason),
      reason,
    );
    if (reason === "UNCERTAIN") {
      assert.match(text(view), /결제 결과 확인이 필요/);
      assert.match(text(view), /승인 결과가 불확실/);
    }
    assert.match(text(view), /주문 금액/);
  }
  hooks.reset();
  api.get = async () => ({
    status: "CANCELED",
    amountKrw: 1000,
    recoveryReason: "EXPIRED",
  });
  hooks.render(Page);
  await hooks.settle();
  assert.equal(text(hooks.render(Page)).includes("pg_token 유실·만료"), false);
});

test("a parent-supplied config is reused without another lookup or hidden Kakao notice", async () => {
  for (const enabled of [false, true]) {
    hooks.reset();
    let reads = 0;
    api.config = async () => {
      reads++;
      return { enabled: true };
    };
    const props = {
      packageId: "package",
      paymentConfig: { enabled, virtualPurchaseEnabled: !enabled },
    };
    hooks.render(Button, props);
    await hooks.settle();
    const view = hooks.render(Button, props);
    assert.equal(reads, 0);
    assert.equal(
      nodes(view).some(
        (n) => n.type === "button" && text(n) === "카카오페이 테스트 결제",
      ),
      enabled,
    );
    assert.equal(text(view).includes("카카오페이 공식 테스트"), enabled);
  }
});
