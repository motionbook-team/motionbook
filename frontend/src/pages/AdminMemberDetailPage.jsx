import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { useAuth } from "../context/authContext.js";
import { adminMemberApi } from "../services/adminMembers.js";
import { MemberDetails } from "../components/members/MemberDetails.jsx";
import { AdminQualificationPanel } from "../components/members/AdminQualificationPanel.jsx";
import styles from "./AuthPage.module.css";

export default function AdminMemberDetailPage() {
  const { memberId } = useParams();
  const { expire, refresh } = useAuth();
  const [response, setResponse] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const requestKey = memberId + ":" + attempt;
  const member = response?.key === requestKey ? response.member : null;
  const error = response?.key === requestKey ? response.error : null;
  useEffect(() => {
    const abort = new AbortController();
    adminMemberApi
      .detail(memberId, { signal: abort.signal })
      .then((received) => {
        if (!abort.signal.aborted)
          setResponse({ key: requestKey, member: received });
      })
      .catch((failure) => {
        if (abort.signal.aborted) return;
        if (failure.status === 401) expire();
        else {
          setResponse({ key: requestKey, error: failure });
          if (failure.status === 403) refresh({ silent: true });
        }
      });
    return () => abort.abort();
  }, [memberId, requestKey, expire, refresh]);
  return (
    <main className="shell inner-page">
      <section className={styles.panel}>
        <Link to="/admin/members">← 회원 목록</Link>
        <div className="eyeline">MEMBER DETAIL</div>
        <h1>회원 상세</h1>
        {error ? (
          <div role="alert">
            <p>{error.message}</p>
            {error.status !== 404 && error.status !== 400 && (
              <button
                className="button dark"
                onClick={() => setAttempt((value) => value + 1)}
              >
                다시 시도
              </button>
            )}
          </div>
        ) : member ? (
          <>
            <MemberDetails member={member} createdAt={member.createdAt} />
            <AdminQualificationPanel key={member.memberId} member={member} />
          </>
        ) : (
          <p role="status">회원 정보를 불러오고 있습니다.</p>
        )}
      </section>
    </main>
  );
}
