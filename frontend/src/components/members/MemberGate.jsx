import { useEffect } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { useAuth } from "../../context/authContext.js";
import styles from "../../pages/AuthPage.module.css";
import useExpertAccess from "./useExpertAccess.js";

export default function MemberGate({ role, children }) {
  const { member, loading, error, refresh } = useAuth();
  const { pathname, search } = useLocation();
  useEffect(() => {
    refresh();
  }, [pathname, refresh]);
  return (
    <MemberRouteAccess
      key={member ? `${member.memberId}:${member.role}:${role ?? ""}` : "guest"}
      role={role}
      member={member}
      loading={loading}
      error={error}
      refresh={refresh}
      returnPath={pathname + search}
    >
      {children}
    </MemberRouteAccess>
  );
}

function MemberRouteAccess({
  role,
  member,
  loading,
  error,
  refresh,
  returnPath,
  children,
}) {
  const expertRoute = role === "EXPERT";
  const expert = useExpertAccess(expertRoute ? member : null);
  if (loading || expert.loading)
    return (
      <main className="shell inner-page" role="status">
        회원 정보를 확인하고 있습니다.
      </main>
    );
  if ((error && !member) || expert.error)
    return (
      <main className="shell inner-page">
        <section className={styles.panel}>
          <h1>연결을 확인해 주세요.</h1>
          <p role="alert">{expert.error || error}</p>
          <button
            className="button dark"
            onClick={expert.error ? expert.retry : () => refresh()}
          >
            다시 시도
          </button>
        </section>
      </main>
    );
  if (!member)
    return <Navigate to="/login" replace state={{ from: returnPath }} />;
  const allowed = expertRoute
    ? expert.allowed
    : !role || member.role === role || member.role === "ADMIN";
  if (!allowed)
    return (
      <main className="shell inner-page">
        <section className={styles.panel}>
          <h1>접근 권한이 없습니다.</h1>
          <p>
            {expertRoute
              ? "활동 가능 상태의 전문가만 이 페이지를 이용할 수 있습니다."
              : "관리자 계정으로 로그인해야 이 페이지를 이용할 수 있습니다."}
          </p>
          <Link
            className="button dark"
            to={expertRoute ? "/mypage" : "/account"}
          >
            {expertRoute ? "마이페이지에서 자격 확인" : "내 계정으로 이동"}
          </Link>
        </section>
      </main>
    );
  return children;
}
