import { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { useAuth } from "../context/authContext.js";
import styles from "./AuthPage.module.css";

const roleNames = { USER: "일반회원", EXPERT: "전문가", ADMIN: "운영자" };

export default function AccountPage() {
  const { member, loading, error: sessionError, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  if (loading)
    return (
      <main className="shell inner-page" role="status">
        로그인 상태를 확인하고 있습니다.
      </main>
    );
  if (!member) return <Navigate to="/login" replace />;

  async function signOut() {
    setBusy(true);
    setError("");
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (failure) {
      setError(
        failure.message || "로그아웃하지 못했습니다. 다시 시도해 주세요.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell inner-page">
      <section className={styles.panel} aria-labelledby="account-title">
        <div className="eyeline">MY ACCOUNT</div>
        <h1 id="account-title">내 계정</h1>
        <p className={styles.intro}>현재 로그인한 회원 정보입니다.</p>
        <dl className={styles.details}>
          <div>
            <dt>이메일</dt>
            <dd>{member.email}</dd>
          </div>
          <div>
            <dt>회원 유형</dt>
            <dd>{roleNames[member.role] || member.role}</dd>
          </div>
          <div>
            <dt>회원 ID</dt>
            <dd>{member.memberId}</dd>
          </div>
        </dl>
        {(error || sessionError) && (
          <p className={styles.error} role="alert">
            {error || sessionError}
          </p>
        )}
        <button className="button dark block" onClick={signOut} disabled={busy}>
          {busy ? "로그아웃 중입니다…" : "로그아웃"}
        </button>
      </section>
    </main>
  );
}
