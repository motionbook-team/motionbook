import { createRoot } from "react-dom/client";
import {
  HashRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useSearchParams,
} from "react-router";
import { AuthContext } from "../src/context/authContext.js";
import MockCheckoutPage from "../src/pages/MockCheckoutPage.jsx";
import PurchaseHistoryPage from "../src/pages/PurchaseHistoryPage.jsx";
import "../src/index.css";
import "../src/App.css";

const demos = [
  ["/checkout?demo=success", "결제 성공 시연"],
  ["/checkout?demo=failed", "결제 실패 시연"],
  ["/checkout?demo=success&auth=guest", "비로그인 결제"],
  ["/purchases", "구매 내역"],
  ["/purchases?demo=empty", "빈 구매 내역"],
  ["/purchases?auth=guest", "비로그인 구매 내역"],
];

export function Preview() {
  const [params] = useSearchParams();
  const auth = {
    member:
      params.get("auth") === "guest" ? null : { memberId: "preview-member" },
    loading: false,
    error: "",
  };

  return (
    <AuthContext.Provider value={auth}>
      <nav className="shell" aria-label="개발 미리보기 메뉴">
        <p className="warning">
          개발 전용 · 시연 데이터와 시연 세션을 사용합니다.
        </p>
        {demos.map(([path, label]) => (
          <Link key={path} className="button light" to={path}>
            {label}
          </Link>
        ))}
      </nav>
      <Routes>
        <Route path="/checkout" element={<MockCheckoutPage />} />
        <Route path="/purchases" element={<PurchaseHistoryPage />} />
        <Route
          path="/login"
          element={
            <p className="shell">
              미리보기 메뉴에서 시연 세션을 선택해 주세요.
            </p>
          }
        />
        <Route
          path="/library"
          element={
            <p className="shell">운동 라이브러리 이동을 확인했습니다.</p>
          }
        />
        <Route path="*" element={<Navigate replace to={demos[0][0]} />} />
      </Routes>
    </AuthContext.Provider>
  );
}

if (import.meta.env.DEV) {
  createRoot(document.getElementById("root")).render(
    <HashRouter>
      <Preview />
    </HashRouter>,
  );
}
