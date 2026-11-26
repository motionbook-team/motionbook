import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router";
import App from "./App.jsx";
import "./index.css";
import { kakaoPaymentHashReturn } from "./services/kakaoPaymentReturn.js";

const paymentReturn = kakaoPaymentHashReturn(window.location);
if (paymentReturn) {
  window.history.replaceState(window.history.state, "", paymentReturn);
}

// 공유용 단일 HTML(file://)에서도 페이지 이동이 가능하도록 HashRouter를 사용합니다.
createRoot(document.getElementById("root")).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);
