import { Fragment, useEffect } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { useAuth } from "../../context/authContext.js";
import styles from "../../pages/AuthPage.module.css";

export default function MemberGate({ role, children }) {
  const { member, loading, error, refresh } = useAuth();
  const { pathname } = useLocation();
  useEffect(() => {
    refresh();
  }, [pathname, refresh]);
  if (loading)
    return (
      <main className="shell inner-page" role="status">
        회원 정보를 확인하고 있습니다.
      </main>
    );
  if (error && !member)
    return (
      <main className="shell inner-page">
        <section className={styles.panel}>
          <h1>연결을 확인해 주세요.</h1>
          <p role="alert">{error}</p>
          <button className="button dark" onClick={() => refresh()}>
            다시 시도
          </button>
        </section>
      </main>
    );
  if (!member)
    return <Navigate to="/login" replace state={{ from: pathname }} />;
  if (role && member.role !== role && member.role !== "ADMIN")
    return (
      <main className="shell inner-page">
        <section className={styles.panel}>
          <h1>접근 권한이 없습니다.</h1>
          <p>현재 계정으로는 이 페이지를 이용할 수 없습니다.</p>
          <Link className="button dark" to="/account">
            내 계정으로 이동
          </Link>
        </section>
      </main>
    );
  return <Fragment key={member.memberId + member.role}>{children}</Fragment>;
}
