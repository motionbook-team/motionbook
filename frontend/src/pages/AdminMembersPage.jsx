import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../context/authContext.js";
import { adminMemberApi } from "../services/adminMembers.js";
import { memberRoleNames } from "./memberNavigation.js";
import styles from "./AdminMembersPage.module.css";

export default function AdminMembersPage() {
  const { expire, refresh } = useAuth();
  const [input, setInput] = useState("");
  const [role, setRole] = useState("");
  const [filters, setFilters] = useState({ q: "", role: "", page: 0 });
  const [response, setResponse] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const requestKey = JSON.stringify([filters, attempt]);
  const result = response?.key === requestKey ? response.result : null;
  const error = response?.key === requestKey ? response.error : null;

  useEffect(() => {
    const abort = new AbortController();
    adminMemberApi
      .list(filters, { signal: abort.signal })
      .then((received) => {
        if (!abort.signal.aborted)
          setResponse({ key: requestKey, result: received });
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
  }, [filters, requestKey, expire, refresh]);

  function search(event) {
    event.preventDefault();
    setFilters({ q: input.trim(), role, page: 0 });
  }

  return (
    <main className="shell inner-page">
      <section className={styles.panel}>
        <Link className={styles.back} to="/admin/account">
          ← 관리자 개인 페이지
        </Link>
        <div className="eyeline">MEMBER DIRECTORY</div>
        <h1>회원 조회</h1>
        <p className={styles.intro}>
          이메일을 선택하면 회원 상세를 확인할 수 있습니다.
        </p>
        <form className={styles.filters} onSubmit={search}>
          <label>
            이메일
            <input
              type="search"
              value={input}
              maxLength={254}
              placeholder="이메일로 검색"
              onChange={(event) => setInput(event.target.value)}
            />
          </label>
          <label>
            회원 유형
            <select
              value={role}
              onChange={(event) => setRole(event.target.value)}
            >
              <option value="">전체</option>
              {Object.entries(memberRoleNames).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button className="button dark" type="submit">
            검색
          </button>
          <button
            className="button"
            type="button"
            onClick={() => {
              setInput("");
              setRole("");
              setFilters({ q: "", role: "", page: 0 });
            }}
          >
            초기화
          </button>
        </form>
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
        ) : !result ? (
          <p role="status">회원 목록을 불러오고 있습니다.</p>
        ) : (
          <>
            <p role="status">총 {result.total}명</p>
            {!result.items.length ? (
              <p className={styles.empty}>조회 조건에 맞는 회원이 없습니다.</p>
            ) : (
              <div className={styles.tableWrap}>
                <table>
                  <caption className={styles.srOnly}>회원 목록</caption>
                  <thead>
                    <tr>
                      <th scope="col">이메일</th>
                      <th scope="col">회원 유형</th>
                      <th scope="col" className={styles.joined}>
                        가입 시각
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.items.map((member) => (
                      <tr key={member.memberId}>
                        <td>
                          <Link
                            to={"/admin/members/" + member.memberId}
                            aria-label={member.email + " 상세 보기"}
                          >
                            {member.email} <span aria-hidden="true">↗</span>
                          </Link>
                        </td>
                        <td>{memberRoleNames[member.role] || member.role}</td>
                        <td className={styles.joined}>
                          <time dateTime={member.createdAt}>
                            {new Date(member.createdAt).toLocaleString("ko-KR")}
                          </time>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <nav className={styles.pagination} aria-label="회원 목록 페이지">
              <button
                className="button"
                disabled={result.page === 0}
                onClick={() =>
                  setFilters((current) => ({
                    ...current,
                    page: current.page - 1,
                  }))
                }
              >
                이전
              </button>
              <span>
                {result.page + 1} /{" "}
                {Math.max(1, Math.ceil(result.total / result.size))}
              </span>
              <button
                className="button"
                disabled={(result.page + 1) * result.size >= result.total}
                onClick={() =>
                  setFilters((current) => ({
                    ...current,
                    page: current.page + 1,
                  }))
                }
              >
                다음
              </button>
            </nav>
          </>
        )}
      </section>
    </main>
  );
}
