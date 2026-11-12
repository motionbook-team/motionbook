import { useLocation, useNavigate } from "react-router";
import styles from "./StatusView.module.css";

const messages = {
  0: [
    "연결을 확인해 주세요",
    "서버에 연결하지 못했어요. 연결 상태를 확인한 뒤 다시 시도해 주세요.",
    "CONNECTION ERROR",
  ],
  401: [
    "로그인이 필요해요",
    "이 기능을 이용하려면 로그인해야 해요.",
    "AUTHENTICATION REQUIRED",
  ],
  403: [
    "접근 권한이 없어요",
    "현재 계정으로는 이 페이지를 이용할 수 없어요.",
    "ACCESS DENIED",
  ],
  404: [
    "페이지를 찾을 수 없어요",
    "주소가 잘못되었거나 페이지가 이동 또는 삭제되었을 수 있어요.",
    "PAGE NOT FOUND",
  ],
  408: [
    "응답 시간이 초과됐어요",
    "서버 응답이 늦어지고 있어요. 잠시 후 다시 시도해 주세요.",
    "REQUEST TIMEOUT",
  ],
  429: [
    "요청이 너무 많아요",
    "잠시 후 다시 시도해 주세요.",
    "TOO MANY REQUESTS",
  ],
  500: [
    "문제가 발생했어요",
    "요청을 처리하는 중 오류가 발생했어요. 잠시 후 다시 이용해 주세요.",
    "SERVER ERROR",
  ],
  502: [
    "서버 연결이 원활하지 않아요",
    "서버 사이에 일시적인 문제가 발생했어요. 잠시 후 다시 시도해 주세요.",
    "BAD GATEWAY",
  ],
  503: [
    "서비스를 잠시 이용할 수 없어요",
    "서버가 점검 중이거나 일시적으로 응답하지 않아요.",
    "SERVICE UNAVAILABLE",
  ],
};

export default function StatusView({ status = 500, inline = false, onRetry }) {
  const navigate = useNavigate();
  const location = useLocation();
  const isHome = location.pathname === "/";
  const code = Number(status);
  const [title, description, label] = messages[code] ?? messages[500];
  const canRetry = [0, 408, 429, 500, 502, 503].includes(code);
  const contents = (
    <div className={`${styles.panel} ${inline ? styles.inline : ""}`}>
      <div className={styles.art} aria-hidden="true">
        <span className={styles.artBack} />
        <span className={styles.artCode}>{code || "!"}</span>
        <span className={styles.dot} />
      </div>
      <span className={styles.eyebrow}>{label}</span>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.description}>{description}</p>
      <div className={styles.actions}>
        {canRetry && (
          <button
            className={styles.primary}
            type="button"
            onClick={onRetry ?? (() => window.location.reload())}
          >
            다시 시도 <span aria-hidden="true">↗</span>
          </button>
        )}
        {!isHome && (
          <button
            className={canRetry ? styles.secondary : styles.primary}
            type="button"
            onClick={() => navigate("/")}
          >
            홈으로 돌아가기 <span aria-hidden="true">↗</span>
          </button>
        )}
      </div>
    </div>
  );
  return inline ? (
    <section aria-label={title} role="alert">
      {contents}
    </section>
  ) : (
    <main className={`shell ${styles.page}`}>{contents}</main>
  );
}
