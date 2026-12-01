import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import LoginRequiredNotice from "../components/members/LoginRequiredNotice.jsx";
import ProfileManagement from "../components/profile/ProfileManagement.jsx";
import { useAuth } from "../context/authContext.js";
import { useExpertQualification } from "../context/expertQualificationContext.js";
import { expertApplicationApi } from "../services/expertApplications.js";
import { memberLinks, memberRoleNames } from "./memberNavigation.js";
import { myPageExpertMenu } from "./myPageExpertMenu.js";
import MyPageActivity from "./MyPageActivity.jsx";
import styles from "./MyPage.module.css";

function MenuCards({ links, variant = "default" }) {
  if (!links?.length) return null;
  const gridClass =
    variant === "admin"
      ? styles.adminGrid
      : variant === "expert"
        ? styles.expertGrid
        : "";
  return (
    <ul className={`${styles.grid} ${gridClass}`}>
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

function ExpertSection({ expire, qualification }) {
  const { summary, loading, error, refresh } = qualification;
  const [sending, setSending] = useState(false);
  const [submissionError, setSubmissionError] = useState("");
  const request = useRef(null);

  useEffect(() => {
    return () => request.current?.abort();
  }, []);

  const menu = myPageExpertMenu(summary);
  const applicationStatus = summary?.latestApplication?.status;
  const statusKey = loading
    ? "loading"
    : error
      ? "unavailable"
      : summary?.qualificationStatus === "ACTIVE"
        ? "active"
        : applicationStatus === "PENDING"
          ? "pending"
          : applicationStatus === "REJECTED"
            ? "rejected"
            : summary?.qualificationStatus === "REVOKED"
              ? "revoked"
              : "default";
  const statusLabel = loading ? "확인 중" : error ? "조회 실패" : menu.status;
  const statusClass =
    statusKey === "active"
      ? styles.statusActive
      : statusKey === "pending"
        ? styles.statusPending
        : statusKey === "rejected" || statusKey === "revoked"
          ? styles.statusRejected
          : styles.statusDefault;
  const description = loading
    ? "전문가 자격 정보를 확인하고 있습니다."
    : error
      ? "전문가 자격 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."
      : menu.description ||
        (menu.status === "활동 가능"
          ? "전문가 콘텐츠와 공개 프로필을 관리할 수 있습니다."
          : menu.canApply
            ? "전문가로 등록하고 콘텐츠와 코칭을 공유해 보세요."
            : "전문가 자격 상태를 확인할 수 있습니다.");

  async function apply() {
    if (request.current || !menu.canApply || loading || error) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setSending(true);
    setSubmissionError("");
    try {
      await expertApplicationApi.apply(signal);
      if (!signal.aborted) refresh();
    } catch (error) {
      if (signal.aborted) return;
      if (error.status === 401) expire();
      else {
        setSubmissionError(error.message);
        if (error.status === 409) refresh();
      }
    } finally {
      request.current = null;
      if (!signal.aborted) setSending(false);
    }
  }

  return (
    <section className={styles.expertPanel} aria-labelledby="mypage-expert">
      <div className={styles.expertHeading}>
        <div>
          <div className={styles.sectionEyeline}>EXPERT STATUS</div>
          <h2 id="mypage-expert">전문가 활동</h2>
        </div>
        <span
          className={`${styles.statusBadge} ${statusClass}`}
          aria-live="polite"
        >
          {statusLabel}
        </span>
      </div>
      <div className={styles.expertContent}>
        <p
          className={styles.expertDescription}
          role={error ? "alert" : undefined}
        >
          {description}
        </p>
        <div className={styles.expertControls}>
          {loading || error ? (
            <div className={styles.expertActions}>
              <button
                className="button light"
                type="button"
                onClick={refresh}
                disabled={loading}
              >
                {loading ? "확인 중…" : "다시 시도"}
              </button>
            </div>
          ) : (
            <>
              {(applicationStatus === "PENDING" || menu.canApply) && (
                <div className={styles.expertActions}>
                  {applicationStatus === "PENDING" && (
                    <button
                      className="button light"
                      type="button"
                      onClick={refresh}
                    >
                      심사 상태 새로고침
                    </button>
                  )}
                  {menu.canApply && (
                    <button
                      className="button dark"
                      type="button"
                      disabled={sending}
                      onClick={apply}
                    >
                      {sending
                        ? "신청 중…"
                        : applicationStatus === "REJECTED"
                          ? "재심사 신청 ↗"
                          : "전문가 활동 신청 ↗"}
                    </button>
                  )}
                </div>
              )}
              {menu.links && <MenuCards links={menu.links} variant="expert" />}
            </>
          )}
        </div>
      </div>
      {submissionError && (
        <p className={styles.expertError} role="alert">
          {submissionError}
        </p>
      )}
    </section>
  );
}

export default function MyPage() {
  const { member, expire, loading, error } = useAuth();
  const qualification = useExpertQualification();
  const location = useLocation();

  useEffect(() => {
    if (location.hash !== "#admin" || member?.role !== "ADMIN") return;
    document.getElementById("admin")?.scrollIntoView({ block: "start" });
  }, [location.hash, member?.role]);

  if (!member) {
    return (
      <main className="shell inner-page history">
        <div className="eyeline">MY PAGE</div>
        <h1>마이페이지</h1>
        {loading ? (
          <div className="empty" role="status">
            {"로그인 상태를 확인하고 있습니다."}
          </div>
        ) : (
          <LoginRequiredNotice
            description={"로그인하면 회원 정보와 내 활동을 확인할 수 있습니다."}
            error={error}
            returnPath="/mypage"
          />
        )}
      </main>
    );
  }

  const memberType =
    member.role !== "ADMIN" &&
    qualification.summary?.qualificationStatus === "ACTIVE"
      ? "전문가 회원"
      : (memberRoleNames[member.role] ?? member.role);

  return (
    <main className={`shell inner-page ${styles.dashboard}`}>
      <div className="eyeline">MY PAGE</div>
      <h1>마이페이지</h1>
      <ProfileManagement
        key={member.memberId}
        member={member}
        memberType={memberType}
      />
      <MyPageActivity key={member.memberId} member={member} />
      <ExpertSection
        key={member.memberId}
        expire={expire}
        qualification={qualification}
      />
      {member.role === "ADMIN" && (
        <section
          className={styles.adminSection}
          id="admin"
          aria-labelledby="mypage-admin"
        >
          <div className={styles.sectionEyeline}>ADMINISTRATION</div>
          <h2 id="mypage-admin">운영 관리</h2>
          <p className={styles.adminDescription}>
            회원 조회, 전문가 신청 심사, 영상 분류를 한곳에서 관리합니다.
          </p>
          <MenuCards
            variant="admin"
            links={memberLinks("ADMIN").filter(({ to }) =>
              to.startsWith("/admin"),
            )}
          />
        </section>
      )}
    </main>
  );
}
