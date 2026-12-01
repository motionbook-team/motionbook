import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { useAuth } from "../context/authContext.js";
import { expertApplicationApi } from "../services/expertApplications.js";
import { adminMemberApi } from "../services/adminMembers.js";
import { expertApplicationsPath } from "./memberNavigation.js";
import styles from "./AdminMembersPage.module.css";
import accountStyles from "./AuthPage.module.css";

const statuses = { PENDING: "심사 대기", APPROVED: "승인", REJECTED: "거절" };

function ApplicationTime({ value }) {
  if (!value) return "—";
  return (
    <time dateTime={value}>{new Date(value).toLocaleString("ko-KR")}</time>
  );
}

function useApplicationRequest(load) {
  const { expire, refresh } = useAuth();
  const [response, setResponse] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const current =
    response?.load === load && response.attempt === attempt ? response : null;

  useEffect(() => {
    const abort = new AbortController();
    load(abort.signal).then(
      (data) => {
        if (!abort.signal.aborted) setResponse({ load, attempt, data });
      },
      (error) => {
        if (abort.signal.aborted) return;
        if (error.status === 401) expire();
        else {
          setResponse({ load, attempt, error });
          if (error.status === 403) refresh();
        }
      },
    );
    return () => abort.abort();
  }, [load, attempt, expire, refresh]);

  return {
    data: current?.data,
    error: current?.error,
    retry: () => setAttempt((value) => value + 1),
  };
}

function RequestError({ error, retry }) {
  return (
    <div role="alert">
      <p>{error.message}</p>
      {error.status !== 400 && error.status !== 404 && (
        <button type="button" className="button" onClick={retry}>
          다시 시도
        </button>
      )}
    </div>
  );
}

export function AdminExpertApplicationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get("status") === "REJECTED" ? "REJECTED" : "PENDING";
  const [page, setPage] = useState(0);
  const load = useCallback(
    (signal) => expertApplicationApi.list(status, page, signal),
    [page, status],
  );
  const { data, error, retry } = useApplicationRequest(load);
  const isRejected = status === "REJECTED";

  function changeStatus(nextStatus) {
    setPage(0);
    setSearchParams(nextStatus === "REJECTED" ? { status: nextStatus } : {});
  }

  return (
    <main className="shell inner-page">
      <section className={styles.panel}>
        <Link className={styles.back} to="/mypage#admin">
          ← 운영 관리
        </Link>
        <h1>전문가 신청 심사</h1>
        <p className={styles.intro}>
          {isRejected
            ? "거절된 신청 이력을 확인하고 새 심사 대기 건을 생성할 수 있습니다."
            : "접수 순서대로 심사 대기 중인 신청을 확인할 수 있습니다."}
        </p>
        <div className={styles.reviewActions} role="group" aria-label="신청 상태 필터">
          <button
            type="button"
            className={isRejected ? "button" : "button dark"}
            aria-pressed={!isRejected}
            onClick={() => changeStatus("PENDING")}
          >
            심사 대기
          </button>
          <button
            type="button"
            className={isRejected ? "button dark" : "button"}
            aria-pressed={isRejected}
            onClick={() => changeStatus("REJECTED")}
          >
            거절 이력
          </button>
        </div>
        {error ? (
          <RequestError error={error} retry={retry} />
        ) : !data ? (
          <p role="status">
            {isRejected ? "거절 이력을" : "심사 대기 목록을"} 불러오고 있습니다.
          </p>
        ) : (
          <>
            {data.items.length ? (
              <ul
                className={styles.applicationList}
                aria-label={isRejected ? "거절된 신청 이력" : "심사 대기 신청"}
              >
                {data.items.map((application) => (
                  <li key={application.applicationId}>
                    <Link
                      to={
                        expertApplicationsPath +
                        "/" +
                        application.applicationId +
                        (isRejected ? "?status=REJECTED" : "")
                      }
                    >
                      신청 상세 보기{" "}
                      <span className={styles.srOnly}>
                        {application.applicationId}
                      </span>
                    </Link>
                    <span>
                      신청 시각{" "}
                      <ApplicationTime value={application.submittedAt} />
                    </span>
                    <span>신청 회원 {application.memberId}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status" className={styles.empty}>
                {isRejected
                  ? "거절된 신청 이력이 없습니다."
                  : "심사 대기 중인 신청이 없습니다."}
              </p>
            )}
            {(page > 0 || data.hasMore) && (
              <nav
                className={styles.pagination}
                aria-label={isRejected ? "거절 이력 페이지" : "심사 대기 목록 페이지"}
              >
                <button
                  type="button"
                  className="button"
                  disabled={page === 0}
                  onClick={() => setPage(page - 1)}
                >
                  이전
                </button>
                <span>{page + 1}페이지</span>
                <button
                  type="button"
                  className="button"
                  disabled={!data.hasMore}
                  onClick={() => setPage(page + 1)}
                >
                  다음
                </button>
              </nav>
            )}
            <button type="button" className="button" onClick={retry}>
              {isRejected ? "거절 이력 새로고침" : "대기 목록 새로고침"}
            </button>
          </>
        )}
      </section>
    </main>
  );
}

export function AdminExpertApplicationDetailPage() {
  const { applicationId } = useParams();
  const [searchParams] = useSearchParams();
  const returnToRejected = searchParams.get("status") === "REJECTED";
  const { expire, refresh } = useAuth();
  const load = useCallback(
    async (signal) => {
      const application = await expertApplicationApi.detail(
        applicationId,
        signal,
      );
      const applicant = await adminMemberApi.detail(application.memberId, {
        signal,
      });
      return { application, applicant };
    },
    [applicationId],
  );
  const { data, error, retry } = useApplicationRequest(load);
  const [decision, setDecision] = useState(null);
  const [reviewed, setReviewed] = useState(null);
  const [sending, setSending] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reapplyConfirm, setReapplyConfirm] = useState(false);
  const [reapplying, setReapplying] = useState(false);
  const [reapplication, setReapplication] = useState(null);
  const [reapplyError, setReapplyError] = useState("");
  const mutation = useRef(null);
  const application = reviewed ?? data?.application;

  useEffect(() => () => mutation.current?.abort(), []);

  async function confirm() {
    if (!decision || mutation.current || application?.status !== "PENDING")
      return;
    const controller = new AbortController();
    mutation.current = controller;
    setSending(true);
    setReviewError("");
    try {
      const result = await expertApplicationApi[decision](
        applicationId,
        controller.signal,
      );
      if (!controller.signal.aborted) setReviewed(result);
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure.status === 401) expire();
      else {
        setReviewError(failure.message);
        if (failure.status === 403) refresh();
        if (failure.status === 409) retry();
      }
    } finally {
      mutation.current = null;
      if (!controller.signal.aborted) {
        setSending(false);
        setDecision(null);
      }
    }
  }

  async function confirmReapply() {
    if (!reapplyConfirm || mutation.current || application?.status !== "REJECTED")
      return;
    const controller = new AbortController();
    mutation.current = controller;
    setReapplying(true);
    setReapplyError("");
    try {
      const result = await expertApplicationApi.reapply(
        applicationId,
        controller.signal,
      );
      if (!controller.signal.aborted) setReapplication(result);
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure.status === 401) expire();
      else {
        setReapplyError(failure.message);
        if (failure.status === 403) refresh();
        if (failure.status === 409) retry();
      }
    } finally {
      mutation.current = null;
      if (!controller.signal.aborted) {
        setReapplying(false);
        setReapplyConfirm(false);
      }
    }
  }

  return (
    <main className="shell inner-page">
      <section className={styles.panel}>
        <Link
          className={styles.back}
          to={expertApplicationsPath + (returnToRejected ? "?status=REJECTED" : "")}
        >
          ← {returnToRejected ? "거절 이력" : "심사 대기 목록"}
        </Link>
        <h1>전문가 신청 상세</h1>
        {reviewError && <p role="alert">{reviewError}</p>}
        {error ? (
          <RequestError error={error} retry={retry} />
        ) : !application ? (
          <p role="status">신청 상세를 불러오고 있습니다.</p>
        ) : (
          <>
            <dl className={accountStyles.details}>
              <div>
                <dt>신청 회원</dt>
                <dd>
                  <Link to={"/admin/members/" + application.memberId}>
                    {data.applicant.email}
                  </Link>
                </dd>
              </div>
              <div>
                <dt>신청 상태</dt>
                <dd>{statuses[application.status] ?? "확인 필요"}</dd>
              </div>
              <div>
                <dt>신청 시각</dt>
                <dd>
                  <ApplicationTime value={application.submittedAt} />
                </dd>
              </div>
              {application.reviewedAt && (
                <div>
                  <dt>심사 시각</dt>
                  <dd>
                    <ApplicationTime value={application.reviewedAt} />
                  </dd>
                </div>
              )}
              {application.previousApplicationId && (
                <div>
                  <dt>이전 거절 신청</dt>
                  <dd>
                    <Link
                      to={
                        expertApplicationsPath +
                        "/" +
                        application.previousApplicationId +
                        "?status=REJECTED"
                      }
                    >
                      기존 심사 기록 보기
                    </Link>
                  </dd>
                </div>
              )}
              {application.reapplicationSource && (
                <div>
                  <dt>재심사 요청 경로</dt>
                  <dd>
                    {application.reapplicationSource === "ADMIN"
                      ? "관리자 요청"
                      : "회원 직접 신청"}
                  </dd>
                </div>
              )}
            </dl>
            {reviewed && (
              <p role="status">신청을 {statuses[reviewed.status]}했습니다.</p>
            )}
            {reapplyError && <p role="alert">{reapplyError}</p>}
            {reapplication && (
              <div className={styles.reviewActions}>
                <p role="status">
                  새 재심사 신청을 접수했습니다. 기존 거절 이력은 그대로 보존됩니다.
                </p>
                <Link
                  className="button dark"
                  to={expertApplicationsPath + "/" + reapplication.applicationId}
                >
                  새 심사 건 열기
                </Link>
              </div>
            )}
            {application.status === "REJECTED" && !reapplication && (
              <div className={styles.reviewActions}>
                {reapplyConfirm ? (
                  <>
                    <p role="status">
                      기존 거절 이력은 변경하지 않고 새 심사 대기 신청을 생성합니다.
                      승인 전까지 전문가 활동 자격은 부여되지 않습니다.
                    </p>
                    <button
                      type="button"
                      className="button dark"
                      disabled={reapplying}
                      onClick={confirmReapply}
                    >
                      {reapplying ? "재심사 신청 중…" : "재심사 요청 확정"}
                    </button>
                    <button
                      type="button"
                      className="button"
                      disabled={reapplying}
                      onClick={() => setReapplyConfirm(false)}
                    >
                      돌아가기
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="button dark"
                    onClick={() => setReapplyConfirm(true)}
                  >
                    재심사 요청
                  </button>
                )}
              </div>
            )}
            {application.status === "PENDING" && (
              <div className={styles.reviewActions}>
                {decision ? (
                  <>
                    <p role="status">
                      {decision === "approve"
                        ? "신청을 승인하면 이 회원의 전문가 활동 자격이 활성화됩니다."
                        : "신청을 거절하면 기존 기록으로 보존되며, 새 신청으로 재심사를 요청할 수 있습니다."}
                    </p>
                    <button
                      type="button"
                      className="button dark"
                      disabled={sending}
                      onClick={confirm}
                    >
                      {decision === "approve" ? "승인 확정" : "거절 확정"}
                    </button>
                    <button
                      type="button"
                      className="button"
                      disabled={sending}
                      onClick={() => setDecision(null)}
                    >
                      돌아가기
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="button dark"
                      onClick={() => setDecision("approve")}
                    >
                      승인
                    </button>
                    <button
                      type="button"
                      className="button"
                      onClick={() => setDecision("reject")}
                    >
                      거절
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
