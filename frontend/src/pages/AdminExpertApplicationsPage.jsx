import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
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
  const [page, setPage] = useState(0);
  const load = useCallback(
    (signal) => expertApplicationApi.pending(page, signal),
    [page],
  );
  const { data, error, retry } = useApplicationRequest(load);

  return (
    <main className="shell inner-page">
      <section className={styles.panel}>
        <Link className={styles.back} to="/mypage#admin">
          ← 운영 관리
        </Link>
        <h1>전문가 신청 심사</h1>
        <p className={styles.intro}>
          접수 순서대로 심사 대기 중인 신청을 확인할 수 있습니다.
        </p>
        {error ? (
          <RequestError error={error} retry={retry} />
        ) : !data ? (
          <p role="status">심사 대기 목록을 불러오고 있습니다.</p>
        ) : (
          <>
            {data.items.length ? (
              <ul
                className={styles.applicationList}
                aria-label="심사 대기 신청"
              >
                {data.items.map((application) => (
                  <li key={application.applicationId}>
                    <Link
                      to={
                        expertApplicationsPath + "/" + application.applicationId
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
                이 페이지에 심사 대기 중인 신청이 없습니다.
              </p>
            )}
            {(page > 0 || data.hasMore) && (
              <nav
                className={styles.pagination}
                aria-label="심사 대기 목록 페이지"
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
              대기 목록 새로고침
            </button>
          </>
        )}
      </section>
    </main>
  );
}

export function AdminExpertApplicationDetailPage() {
  const { applicationId } = useParams();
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

  return (
    <main className="shell inner-page">
      <section className={styles.panel}>
        <Link className={styles.back} to={expertApplicationsPath}>
          ← 심사 대기 목록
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
            </dl>
            {reviewed && (
              <p role="status">신청을 {statuses[reviewed.status]}했습니다.</p>
            )}
            {application.status === "PENDING" && (
              <div className={styles.reviewActions}>
                {decision ? (
                  <>
                    <p role="status">
                      {decision === "approve"
                        ? "신청을 승인하면 이 회원의 전문가 활동 자격이 활성화됩니다."
                        : "신청을 거절할까요? 현재는 거절된 신청의 재신청을 받을 수 없습니다."}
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
