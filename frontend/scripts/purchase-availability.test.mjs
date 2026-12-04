import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";
const id = "virtual:availability-hooks";
const source = `
let slots=[], cursor=0, effects=[], member={memberId:"buyer",role:"USER"};
export function reset(signedIn=true){slots=[];cursor=0;effects=[];navigations=[];member=signedIn?{memberId:"buyer",role:"USER"}:null;}
export function render(Component,props={}){cursor=0;return Component(props);}
export function useState(initial){const n=cursor++;if(!(n in slots))slots[n]=initial;return [slots[n],v=>{slots[n]=typeof v==='function'?v(slots[n]):v;}];}
export function useRef(initial){const n=cursor++;if(!(n in slots))slots[n]={current:initial};return slots[n];}
export function useEffect(effect,deps){const n=cursor++;const prev=slots[n];if(!prev || deps?.some((v,i)=>v!==prev[i])){slots[n]=deps||[];effects.push(effect);}}
export async function settle(){for(const e of effects.splice(0))e();await new Promise(resolve=>setImmediate(resolve));}
export function useAuth(){return {member,loading:false,expire(){}};}
export function useParams(){return {id:"item",referenceId:location.pathname.startsWith("/checkout/")?location.pathname.slice(10):"reference"};}
let navigations=[];
export function navigationCalls(){return [...navigations];}
export function useNavigate(){return path=>navigations.push(path);}
export function useCallback(callback){return callback;}
let location={pathname:"/account",search:""};
export function setLocation(pathname){location={pathname,search:""};}
export function useLocation(){return location;}
export function useSearchParams(){return [new URLSearchParams()];}
export function Link(){return null;}
export function Navigate(){return null;}
`;
const vite = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
  plugins: [
    {
      name: "availability-components",
      enforce: "pre",
      resolveId(v) {
        if (v === id) return "\0" + id;
      },
      load(v) {
        if (v === "\0" + id) return source;
      },
      transform(code, path) {
        if (
          path
            .replaceAll("\\", "/")
            .endsWith("/src/services/usePaymentConfig.js")
        )
          return code.replace('from "react"', `from "${id}"`);
        if (
          path
            .replaceAll("\\", "/")
            .endsWith("/src/components/useLoginReturn.js")
        )
          return code.replaceAll(
            /from "(?:react|react-router|..\/context\/authContext\.js)"/g,
            `from "${id}"`,
          );
        if (
          /\/src\/pages\/(PackageDetailPage|ReferenceDetailPage|MockCheckoutPage|SalesPanel)\.jsx$/.test(
            path.replaceAll("\\", "/"),
          )
        )
          return code
            .replace('from "react"', `from "${id}"`)
            .replace('from "react-router"', `from "${id}"`)
            .replace('from "../context/authContext.js"', `from "${id}"`);
      },
    },
  ],
});
after(() => vite.close());
const hooks = await vite.ssrLoadModule(id);
const { default: Package } = await vite.ssrLoadModule(
  "/src/pages/PackageDetailPage.jsx",
);
const { default: Reference } = await vite.ssrLoadModule(
  "/src/pages/ReferenceDetailPage.jsx",
);
const { default: ReferenceCards } = await vite.ssrLoadModule(
  "/src/components/videos/ReferenceCards.jsx",
);
const { default: Checkout } = await vite.ssrLoadModule(
  "/src/pages/MockCheckoutPage.jsx",
);
const { commerceApi } = await vite.ssrLoadModule("/src/services/commerce.js");
const { referenceApi } = await vite.ssrLoadModule(
  "/src/services/references.js",
);
const { purchaseApi } = await vite.ssrLoadModule("/src/services/purchases.js");
const { refreshPurchaseConflict } = await vite.ssrLoadModule(
  "/src/services/purchaseAvailability.js",
);
const { kakaoPaymentApi: paymentApi } = await vite.ssrLoadModule(
  "/src/services/kakaoPayments.js",
);
paymentApi.config = async () => ({
  enabled: false,
  virtualPurchaseEnabled: true,
});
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
function button(root, label) {
  return nodes(root).find((n) => n.type === "button" && text(n) === label);
}
const item = {
  packageId: "item",
  expertId: "seller",
  title: "Package",
  priceKrw: 1000,
  publicationStatus: "PUBLISHED",
  videos: [
    { referenceId: "reference", title: "Video", processingStatus: "READY" },
  ],
};
const conflict = () => Object.assign(new Error("conflict"), { status: 409 });

test("reference card prices follow the existing free and package decisions", () => {
  for (const [fields, price] of [
    [{ accessMode: "FREE", priceKrw: 0 }, "무료"],
    [{ accessMode: "FREE", priceKrw: 9998 }, "무료"],
    [{ accessMode: "INDIVIDUAL", priceKrw: 0 }, "0원"],
    [{ accessMode: "BOTH", priceKrw: 0 }, "0원"],
    [{ accessMode: "BOTH", priceKrw: 9998 }, "9,998원"],
    [{ accessMode: "INDIVIDUAL", priceKrw: 9998 }, "9,998원"],
    [{ accessMode: "PACKAGE_ONLY", priceKrw: 0 }, "패키지 전용"],
    [{ packageId: "package", priceKrw: 30000, videos: [] }, "30,000원"],
  ]) {
    const view = ReferenceCards({
      items: [{ referenceId: "reference", title: "Video", ...fields }],
    });
    assert.ok(
      nodes(view).some((n) => n.type === "strong" && text(n) === price),
    );
  }
});

test("reference detail separates sale states without removing existing access", async () => {
  for (const [
    owner,
    mode,
    purchasable,
    status,
    accessible,
    expected,
    price = 9998,
  ] of [
    [false, "FREE", false, null, true, "바로 이용 가능"],
    [false, "FREE", false, null, true, "바로 이용 가능", 0],
    [
      false,
      "INDIVIDUAL",
      false,
      null,
      false,
      "현재 구매 불가 (판매 미등록·중지 또는 판매 조건 미충족)",
      0,
    ],
    [
      false,
      "BOTH",
      false,
      null,
      false,
      "현재 구매 불가 (판매 미등록·중지 또는 판매 조건 미충족)",
      0,
    ],
    [false, "BOTH", true, null, false, "유료 · 판매 중"],
    [false, "INDIVIDUAL", true, null, false, "유료 · 판매 중"],
    [true, "INDIVIDUAL", false, "UNREGISTERED", false, "판매 미등록"],
    [true, "INDIVIDUAL", false, "STOPPED", true, "판매 중지"],
    [false, "PACKAGE_ONLY", false, null, true, "패키지 전용"],
    [
      false,
      "INDIVIDUAL",
      false,
      null,
      false,
      "현재 구매 불가 (판매 미등록·중지 또는 판매 조건 미충족)",
    ],
  ]) {
    hooks.reset();
    referenceApi.get = async () => ({
      referenceId: "reference",
      expertId: owner ? "buyer" : "seller",
      title: "Video",
      exerciseId: "SQUAT",
      processingStatus: "READY",
      accessMode: mode,
      priceKrw: price,
    });
    referenceApi.feedback.get = async () => ({
      reviews: [],
      comments: [],
      likes: 0,
      myReview: {},
    });
    let saleReads = 0;
    commerceApi.productSaleStatus = async () => {
      saleReads++;
      return { status };
    };
    commerceApi.accessVideo = async () => ({
      accessible,
      free: mode === "FREE",
      individuallyPurchasable: purchasable,
      packageIds: mode === "PACKAGE_ONLY" ? ["package"] : [],
    });
    hooks.render(Reference);
    await hooks.settle();
    const view = hooks.render(Reference);
    assert.ok(
      nodes(view).some((n) => n.type === "span" && text(n) === expected),
      expected,
    );
    assert.equal(saleReads, owner ? 1 : 0);
    if (["INDIVIDUAL", "BOTH"].includes(mode)) {
      const expectedPrice = price.toLocaleString("ko-KR") + "원";
      assert.ok(text(view).includes(expectedPrice));
      const card = ReferenceCards({
        items: [
          {
            referenceId: "reference",
            title: "Video",
            accessMode: mode,
            priceKrw: price,
          },
        ],
      });
      assert.ok(
        nodes(card).some(
          (n) => n.type === "strong" && text(n) === expectedPrice,
        ),
      );
    }
    if (accessible)
      assert.equal(
        button(view, "이 영상과 내 동작 비교하기 ↗").props.disabled,
        false,
      );
    if (!purchasable)
      assert.equal(
        button(view, "개별 영상 테스트 구매 (실제 결제 없음)"),
        undefined,
      );
  }
});

test("package purchase flag is fail closed while existing ownership still permits comparison", async () => {
  for (const purchasable of [true, false, undefined]) {
    hooks.reset();
    commerceApi.package = async () => ({ ...item, purchasable });
    commerceApi.purchases = async () => [];
    hooks.render(Package);
    await hooks.settle();
    const view = hooks.render(Package);
    assert.equal(
      button(
        view,
        purchasable ? "테스트 구매 (결제 연동 전)" : "현재 구매 불가",
      ).props.disabled,
      !purchasable,
    );
  }
  hooks.reset();
  commerceApi.package = async () => ({ ...item, purchasable: false });
  commerceApi.purchases = async () => [
    { productType: "PACKAGE", productId: "item", status: "COMPLETED" },
  ];
  hooks.render(Package);
  await hooks.settle();
  const view = hooks.render(Package);
  assert.equal(
    button(view, "이 영상과 내 동작 비교하기 ↗").props.disabled,
    false,
  );
  assert.equal(button(view, "현재 구매 불가"), undefined);
});
test("package 409 refreshes metadata and ownership once without retrying purchase", async () => {
  hooks.reset();
  let reads = 0,
    buys = 0;
  commerceApi.package = async () => ({ ...item, purchasable: ++reads === 1 });
  commerceApi.purchases = async () => [];
  commerceApi.purchasePackage = async () => {
    buys++;
    throw conflict();
  };
  hooks.render(Package);
  await hooks.settle();
  await button(
    hooks.render(Package),
    "테스트 구매 (결제 연동 전)",
  ).props.onClick();
  const view = hooks.render(Package);
  assert.equal(reads, 2);
  assert.equal(buys, 1);
  assert.match(text(view), /현재 구매할 수 없는 상품/);
  assert.equal(button(view, "현재 구매 불가").props.disabled, true);
});
test("single-video 409 reloads access; an existing grant is never inferred from sale availability", async () => {
  hooks.reset();
  let reads = 0,
    buys = 0;
  referenceApi.get = async () => ({
    referenceId: "reference",
    title: "Video",
    exerciseId: "SQUAT",
    accessMode: "INDIVIDUAL",
    priceKrw: 1000,
    processingStatus: "READY",
  });
  referenceApi.feedback.get = async () => ({
    reviews: [],
    comments: [],
    likes: 0,
    myReview: {},
  });
  commerceApi.accessVideo = async () => ({
    accessible: false,
    free: false,
    individuallyPurchasable: ++reads === 1,
    packageIds: [],
  });
  commerceApi.purchaseVideo = async () => {
    buys++;
    throw conflict();
  };
  hooks.render(Reference);
  await hooks.settle();
  await button(
    hooks.render(Reference),
    "개별 영상 테스트 구매 (실제 결제 없음)",
  ).props.onClick();
  const view = hooks.render(Reference);
  assert.equal(reads, 2);
  assert.equal(buys, 1);
  assert.equal(
    button(view, "개별 영상 테스트 구매 (실제 결제 없음)"),
    undefined,
  );
  assert.match(text(view), /현재 구매할 수 없는 상품/);
  hooks.reset();
  commerceApi.accessVideo = async () => ({
    accessible: true,
    free: false,
    individuallyPurchasable: false,
    packageIds: [],
  });
  hooks.render(Reference);
  await hooks.settle();
  assert.equal(
    button(hooks.render(Reference), "이 영상과 내 동작 비교하기 ↗").props
      .disabled,
    false,
  );
});
test("checkout login return and direct access preserve the reference and use detail payment policy", async () => {
  let buys = 0;
  purchaseApi.buy = async () => {
    buys++;
  };
  for (const enabled of [true, false]) {
    for (const virtualPurchaseEnabled of [true, false]) {
      paymentApi.config = async () => ({ enabled, virtualPurchaseEnabled });
      hooks.reset(false);
      hooks.setLocation("/checkout/11111111-1111-4111-8111-111111111111");
      const guest = hooks.render(Checkout);
      assert.equal(guest.props.phase, "guest");
      const guestView = hooks.render(guest.type, guest.props);
      const login = nodes(guestView).find((n) => n.props?.to === "/login");
      assert.equal(
        login.props.state.from,
        "/checkout/11111111-1111-4111-8111-111111111111",
      );
      hooks.reset(true);
      const redirected = hooks.render(Checkout);
      assert.equal(
        redirected.props.to,
        "/videos/11111111-1111-4111-8111-111111111111",
      );
      assert.equal(redirected.props.replace, true);
      assert.equal(redirected.props.onPay, undefined);
    }
  }
  // No checkout purchase handler exists while config is unresolved or fails either.
  for (const config of [
    () => new Promise(() => {}),
    async () => {
      throw new Error("unavailable");
    },
  ]) {
    paymentApi.config = config;
    hooks.reset();
    const view = hooks.render(Checkout);
    assert.equal(view.props.to, "/videos/11111111-1111-4111-8111-111111111111");
    assert.equal(button(view, "결제하기"), undefined);
  }
  assert.equal(buys, 0);
  hooks.setLocation("/account");
});
test("failed conflict refresh discards stale eligibility and distinguishes non-conflict errors", async () => {
  let calls = 0;
  const result = await refreshPurchaseConflict(conflict(), async () => {
    calls++;
    throw new Error("offline");
  });
  assert.equal(calls, 1);
  assert.equal(result.data, null);
  assert.match(result.message, /새로고침/);
  const unauthorized = { status: 401 };
  await assert.rejects(
    () => refreshPurchaseConflict(unauthorized, () => assert.fail()),
    (e) => e === unauthorized,
  );
});

test("single and package pages share server payment selection for guests and members", async () => {
  for (const Page of [Reference, Package])
    for (const signedIn of [false, true])
      for (const [enabled, demo] of [
        [false, false],
        [false, true],
        [true, false],
        [true, true],
      ]) {
        hooks.reset(signedIn);
        paymentApi.config = async () => ({
          enabled,
          virtualPurchaseEnabled: !enabled && demo,
        });
        referenceApi.get = async () => ({
          referenceId: "item",
          expertId: "seller",
          title: "Video",
          exerciseId: "SQUAT",
          priceKrw: 1000,
          accessMode: "INDIVIDUAL",
          processingStatus: "READY",
          publicationStatus: "PUBLISHED",
        });
        referenceApi.feedback.get = async () => ({
          reviews: [],
          comments: [],
          likes: 0,
          myReview: {},
        });
        commerceApi.accessVideo = async () => ({
          accessible: false,
          free: false,
          individuallyPurchasable: true,
          packageIds: [],
        });
        commerceApi.package = async () => ({ ...item, purchasable: true });
        commerceApi.purchases = async () => [];
        hooks.render(Page);
        await hooks.settle();
        const view = hooks.render(Page);
        const kakao = nodes(view).filter(
          (n) =>
            typeof n.type === "function" && n.type.name === "KakaoPayButton",
        );
        assert.equal(kakao.length, enabled ? 1 : 0);
        const legacy = nodes(view).filter(
          (n) =>
            n.type === "button" && /로그인 후 구매|테스트 구매/.test(text(n)),
        );
        assert.equal(legacy.length, !enabled && demo ? 1 : 0);
        if (!enabled && !demo)
          assert.match(text(view), /신규 유료 구매를 사용할 수 없습니다/);
        if (enabled) assert.equal(kakao[0].props.paymentConfig.enabled, true);
      }
});
test("config loading and failure never fall back to virtual purchase and can retry", async () => {
  for (const Page of [Reference, Package]) {
    hooks.reset();
    let resolveConfig;
    paymentApi.config = () =>
      new Promise((resolve) => {
        resolveConfig = resolve;
      });
    hooks.render(Page);
    await hooks.settle();
    let view = hooks.render(Page);
    assert.match(text(view), /결제 설정을 확인/);
    assert.equal(
      nodes(view).some(
        (n) =>
          n.type === "button" && /테스트 구매|로그인 후 구매/.test(text(n)),
      ),
      false,
    );
    resolveConfig({ enabled: false, virtualPurchaseEnabled: false });
    await hooks.settle();
    assert.match(text(hooks.render(Page)), /신규 유료 구매/);
    hooks.reset();
    paymentApi.config = async () => {
      throw new Error("settings offline");
    };
    hooks.render(Page);
    await hooks.settle();
    view = hooks.render(Page);
    assert.match(text(view), /settings offline/);
    assert.equal(
      nodes(view).some(
        (n) =>
          n.type === "button" && /테스트 구매|로그인 후 구매/.test(text(n)),
      ),
      false,
    );
    paymentApi.config = async () => ({
      enabled: false,
      virtualPurchaseEnabled: true,
    });
    button(view, "결제 설정 다시 조회").props.onClick();
    hooks.render(Page);
    await hooks.settle();
    view = hooks.render(Page);
    assert.equal(
      nodes(view).some(
        (n) => n.type === "button" && /테스트 구매/.test(text(n)),
      ),
      true,
    );
  }
});

test("an incomplete config response fails closed rather than guessing virtual availability", async () => {
  for (const Page of [Reference, Package]) {
    hooks.reset();
    paymentApi.config = async () => ({ enabled: false });
    hooks.render(Page);
    await hooks.settle();
    const view = hooks.render(Page);
    assert.match(text(view), /결제 설정 응답/);
    assert.equal(
      nodes(view).some(
        (n) =>
          n.type === "button" && /테스트 구매|로그인 후 구매/.test(text(n)),
      ),
      false,
    );
  }
});

test("sales notice follows payment config and preserves sale and refund records", async () => {
  const { default: Sales } = await vite.ssrLoadModule(
    "/src/pages/SalesPanel.jsx",
  );
  commerceApi.sales = async () => [
    {
      purchaseId: "sale",
      title: "판매 영상",
      productType: "SINGLE",
      amountKrw: 1000,
      status: "COMPLETED",
      createdAt: "2026-11-27",
    },
    {
      purchaseId: "refund",
      title: "환불 패키지",
      productType: "PACKAGE",
      amountKrw: 2000,
      status: "REFUNDED",
      createdAt: "2026-11-27",
    },
  ];
  for (const [enabled, virtualPurchaseEnabled, expected] of [
    [true, false, "카카오페이 테스트 결제가 지원됩니다."],
    [true, true, "카카오페이 테스트 결제가 지원됩니다."],
    [false, true, "현재 테스트 구매 방식으로 운영됩니다."],
    [false, false, "현재 신규 유료 구매가 제한되어 있습니다."],
  ]) {
    hooks.reset();
    paymentApi.config = async () => ({ enabled, virtualPurchaseEnabled });
    assert.ok(text(hooks.render(Sales)).includes("결제 설정 확인 중"));
    await hooks.settle();
    const view = text(hooks.render(Sales));
    assert.ok(view.includes(expected));
    assert.ok(!view.includes("실제 결제 연동 전"));
    for (const value of [
      "1,000원",
      "환불 처리 기록",
      "판매 영상",
      "환불 패키지",
      "구매 완료",
    ])
      assert.ok(view.includes(value));
  }
  hooks.reset();
  paymentApi.config = async () => {
    throw new Error("config unavailable");
  };
  hooks.render(Sales);
  await hooks.settle();
  const failed = text(hooks.render(Sales));
  assert.ok(failed.includes("결제 설정을 확인할 수 없습니다."));
  assert.ok(!failed.includes("현재 테스트 구매 방식으로 운영됩니다."));
  assert.ok(failed.includes("판매 영상"));
});

async function readinessView({
  exerciseId = "SQUAT",
  readiness,
  signedIn = true,
  accessible = true,
  free = true,
} = {}) {
  hooks.reset(signedIn);
  paymentApi.config = async () => ({
    enabled: false,
    virtualPurchaseEnabled: true,
  });
  referenceApi.get = async () => ({
    referenceId: "reference",
    expertId: "seller",
    title: "Readiness video",
    exerciseId,
    processingStatus: "READY",
    accessMode: free ? "FREE" : "INDIVIDUAL",
    priceKrw: free ? 0 : 1000,
  });
  referenceApi.feedback.get = async () => ({
    reviews: [],
    comments: [],
    likes: 0,
    myReview: {},
  });
  commerceApi.accessVideo = async () => ({
    accessible,
    free,
    individuallyPurchasable: !free,
    packageIds: [],
    ...(readiness === undefined
      ? {}
      : { squatPrecisionProfileReady: readiness }),
  });
  hooks.render(Reference);
  await hooks.settle();
  return hooks.render(Reference);
}

for (const exerciseId of ["SQUAT", "PUSHUP", "PLANK"]) {
  for (const readiness of [true, false, null, undefined]) {
    for (const signedIn of [true, false]) {
      test(`practice readiness ${exerciseId}/${readiness}, signedIn=${signedIn}`, async () => {
        const view = await readinessView({ exerciseId, readiness, signedIn });
        const pending = exerciseId === "SQUAT" && readiness === false;
        const action = button(
          view,
          pending ? "운동 분석 준비 중" : "이 영상과 내 동작 비교하기 ↗",
        );
        assert.ok(action);
        assert.equal(action.props.disabled, pending);
        const notice = nodes(view).find(
          (n) => n.props?.id === "squat-precision-notice",
        );
        assert.equal(Boolean(notice), pending);
        if (pending) {
          assert.match(text(notice), /현재 운동 분석을 준비 중입니다/);
          assert.equal(action.props["aria-describedby"], notice.props.id);
        }
        // Exercise the handler directly as well as checking the disabled button.
        action.props.onClick();
        assert.deepEqual(
          hooks.navigationCalls(),
          signedIn && !pending
            ? ["/compare?referenceId=reference&returnTo=%2Fvideos%2Freference"]
            : [],
        );
        const next = hooks.render(Reference);
        const loginNotice = nodes(next).some((n) =>
          n.props?.description?.includes("내 자세를 등록해"),
        );
        assert.equal(loginNotice, !signedIn && !pending);
        const player = nodes(view).find((n) => n.props?.videoKey === "item");
        assert.ok(
          player?.props.src,
          "existing video playback remains available",
        );
      });
    }
  }
}

test("pending precision preparation does not disable purchases or grant video access", async () => {
  for (const signedIn of [true, false]) {
    const view = await readinessView({
      readiness: false,
      signedIn,
      accessible: false,
      free: false,
    });
    assert.equal(button(view, "운동 분석 준비 중").props.disabled, true);
    if (signedIn) {
      const purchase = button(view, "개별 영상 테스트 구매 (실제 결제 없음)");
      assert.ok(purchase);
      assert.equal(Boolean(purchase.props.disabled), false);
    } else assert.ok(button(view, "로그인 후 구매"));
    const player = nodes(view).find((n) => n.props?.videoKey === "item");
    assert.equal(player.props.src, null);
  }
});
