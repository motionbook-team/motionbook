import { useEffect, useState } from "react";
import { useAuth } from "../context/authContext.js";
import { authApi } from "../services/auth.js";
import {
  MemberDetails,
  MemberLinks,
} from "../components/members/MemberDetails.jsx";
import styles from "./AuthPage.module.css";
import { useExpertQualification } from "../context/expertQualificationContext.js";

export default function RoleAccountPage({ role }) {
  const { expire, refresh } = useAuth();
  const [response, setResponse] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const expert = role === "EXPERT";
  const requestKey = role + ":" + attempt;
  const account = response?.key === requestKey ? response.member : null;
  const error = response?.key === requestKey ? response.error : null;
  const { summary } = useExpertQualification();
  const qualification = summary?.qualificationStatus;

  useEffect(() => {
    const abort = new AbortController();
    authApi
      .account(expert ? "expert" : "admin", { signal: abort.signal })
      .then((member) => {
        if (!abort.signal.aborted) setResponse({ key: requestKey, member });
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
  }, [expert, requestKey, expire, refresh]);

  return (
    <main className="shell inner-page">
      <section className={styles.panel}>
        <div className="eyeline">
          {expert ? "EXPERT ACCOUNT" : "ADMIN ACCOUNT"}
        </div>
        <h1>{expert ? "전문가 개인 페이지" : "관리자 개인 페이지"}</h1>
        <p className={styles.intro}>
          {expert
            ? "계정 정보를 확인하고 등록 영상을 관리할 수 있습니다."
            : "계정 정보를 확인하고 회원 조회와 영상 관리로 이동할 수 있습니다."}
        </p>
        {error ? (
          <div role="alert">
            <p>{error.message}</p>
            <button
              className="button dark"
              onClick={() => setAttempt((value) => value + 1)}
            >
              다시 시도
            </button>
          </div>
        ) : account ? (
          <>
            <MemberDetails member={account} />
            <MemberLinks
              role={account.role}
              expertAccess={expert || qualification === "ACTIVE"}
              salesAccess={
                expert ||
                qualification === "ACTIVE" ||
                qualification === "REVOKED"
              }
            />
          </>
        ) : (
          <p role="status">계정 정보를 불러오고 있습니다.</p>
        )}
      </section>
    </main>
  );
}
