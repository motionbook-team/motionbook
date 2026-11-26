import ProfileManagement from "../components/profile/ProfileManagement.jsx";
import { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { useAuth } from "../context/authContext.js";
import styles from "./AuthPage.module.css";
import {
  MemberDetails,
  MemberLinks,
} from "../components/members/MemberDetails.jsx";
import { useExpertQualification } from "../context/expertQualificationContext.js";

export default function AccountPage() {
  const { member, loading, error: sessionError, logout } = useAuth();
  const { summary } = useExpertQualification();
  const qualification = summary?.qualificationStatus;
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
        <MemberDetails member={member} />
        <MemberLinks
          role={member.role}
          expertAccess={qualification === "ACTIVE"}
          salesAccess={
            qualification === "ACTIVE" || qualification === "REVOKED"
          }
        />
        <ProfileManagement key={member.memberId} member={member} />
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
