import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import ExpertPhoto from "../components/experts/ExpertPhoto.jsx";
import { useAuth } from "../context/authContext.js";
import { memberRequest } from "../services/memberClient.js";
import { memberLinks, memberRoleNames } from "./memberNavigation.js";
import { myPageExpertMenu } from "./myPageExpertMenu.js";
import MyPageActivity from "./MyPageActivity.jsx";
import styles from "./MyPage.module.css";

const activityLinks = [
  { to: "/my-learning", label: "내 학습실" },
  { to: "/history", label: "내 운동 기록" },
  { to: "/history?tab=learning", label: "구매 내역" },
];

function MenuCards({ links }) {
  return (
    <ul className={styles.grid}>
      {links.map(({ to, label }) => (
        <li key={to}>
          <Link className={styles.card} to={to}>
            <span>{label}</span>
            <span aria-hidden="true">↗</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function AccountSection({ member, loading, error, refresh }) {
  return (
    <section className={styles.section} aria-labelledby="mypage-account">
      <h2 id="mypage-account">회원 정보</h2>
      {member ? (
        <div className={styles.account}>
          <div className={styles.avatar}>
            <ExpertPhoto
              name={member.nickname || "회원"}
              url={member.profileImageUrl}
            />
          </div>
          <div className={styles.identity}>
            <strong>{member.nickname || "닉네임 미등록"}</strong>
            <span>{memberRoleNames[member.role] ?? member.role}</span>
          </div>
        </div>
      ) : loading ? (
        <p role="status">회원 정보를 확인하고 있습니다.</p>
      ) : error ? (
        <p role="alert">
          {error}{" "}
          <button className="button" type="button" onClick={() => refresh()}>
            다시 시도
          </button>
        </p>
      ) : (
        <p>
          <Link className="underlink" to="/login" state={{ from: "/mypage" }}>
            로그인
          </Link>
          하면 내 정보를 확인할 수 있습니다.
        </p>
      )}
      <MenuCards links={[{ to: "/account", label: "내 정보 관리" }]} />
    </section>
  );
}

function ExpertSection({ expire }) {
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState(null);
  const [sending, setSending] = useState(false);
  const [submissionError, setSubmissionError] = useState("");
  const request = useRef(null);

  useEffect(() => {
    const abort = new AbortController();
    request.current = abort;
    memberRequest("/expert-applications/me", { signal: abort.signal })
      .then((data) => {
        if (!abort.signal.aborted) setResponse({ attempt, data });
      })
      .catch((error) => {
        if (abort.signal.aborted) return;
        if (error.status === 401) expire();
        else setResponse({ attempt, error });
      });
    return () => abort.abort();
  }, [attempt, expire]);

  const current = response?.attempt === attempt ? response : null;
  const menu = myPageExpertMenu(current?.data);

  async function apply() {
    const signal = request.current?.signal;
    if (sending || !signal || signal.aborted) return;
    setSending(true);
    setSubmissionError("");
    try {
      await memberRequest("/expert-applications", { method: "POST", signal });
      if (!signal.aborted) setAttempt((value) => value + 1);
    } catch (error) {
      if (signal.aborted) return;
      if (error.status === 401) expire();
      else {
        setSubmissionError(error.message);
        if (error.status === 409) setAttempt((value) => value + 1);
      }
    } finally {
      if (!signal.aborted) setSending(false);
    }
  }

  return (
    <section className={styles.section} aria-labelledby="mypage-expert">
      <h2 id="mypage-expert">전문가 활동</h2>
      {!current ? (
        <p role="status">전문가 자격 상태를 확인하고 있습니다.</p>
      ) : current.error ? (
        <p role="alert">
          {current.error.message}{" "}
          <button
            className="button"
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
          >
            다시 시도
          </button>
        </p>
      ) : (
        <>
          <p className={styles.qualification} role="status">
            {menu.status}
          </p>
          {menu.description && <p>{menu.description}</p>}
          {menu.links && <MenuCards links={menu.links} />}
          {menu.canApply && (
            <button
              className="button dark"
              type="button"
              disabled={sending}
              onClick={apply}
            >
              {sending ? "신청 중…" : "전문가 활동 신청"}
            </button>
          )}
        </>
      )}
      {submissionError && <p role="alert">{submissionError}</p>}
    </section>
  );
}

export default function MyPage() {
  const { member, expire, loading, error, refresh } = useAuth();
  return (
    <main className="shell inner-page">
      <h1>마이페이지</h1>
      <AccountSection
        member={member}
        loading={loading}
        error={error}
        refresh={refresh}
      />
      <section className={styles.section} aria-labelledby="mypage-activity">
        <h2 id="mypage-activity">내 활동</h2>
        <MenuCards links={activityLinks} />
        {member && <MyPageActivity key={member.memberId} member={member} />}
      </section>
      {member && <ExpertSection key={member.memberId} expire={expire} />}
      {member?.role === "ADMIN" && (
        <section className={styles.section} aria-labelledby="mypage-admin">
          <h2 id="mypage-admin">운영 관리</h2>
          <MenuCards
            links={memberLinks("ADMIN").filter(({ to }) =>
              to.startsWith("/admin"),
            )}
          />
        </section>
      )}
    </main>
  );
}
