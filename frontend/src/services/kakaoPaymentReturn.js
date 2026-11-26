import { memberReturnPath } from "../pages/memberNavigation.js";

// KakaoPay appends pg_token to an ordinary callback URL's query, not its fragment.
// Normalize only our callback before HashRouter reads the initial location.
export function kakaoPaymentHashReturn({ pathname, search, hash }) {
  if (
    hash ||
    !/^\/payments\/kakaopay\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(
      pathname,
    )
  )
    return null;
  const route = memberReturnPath(pathname + search);
  return route === "/account" ? null : "/#" + route;
}
