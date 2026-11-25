import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { useAuth } from "../context/authContext.js";
import { authApi } from "../services/auth.js";
import styles from "./AuthPage.module.css";
import { loginCancelPath, memberReturnPath } from "./memberNavigation.js";

export default function AuthPage({ mode = "login" }) {
  const signup = mode === "signup";
  const { member, loading, error: sessionError, notice, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email || "");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const returnPath = memberReturnPath(location.state?.from);
  if (!loading && member) return <Navigate to={returnPath} replace />;

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (signup && password !== confirmation) {
      setError("비밀번호가 일치하지 않습니다.");
      return;
    }
    setBusy(true);
    try {
      const credentials = { email, password };
      if (signup) {
        const registered = await authApi.signup(credentials);
        navigate("/login", {
          replace: true,
          state: {
            registered: true,
            email: registered.email,
            from: returnPath,
          },
        });
      } else {
        await login(credentials);
        navigate(returnPath, { replace: true });
      }
    } catch (failure) {
      setError(
        failure.message || "요청을 완료하지 못했습니다. 다시 시도해 주세요.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell inner-page">
      <section className={styles.panel} aria-labelledby="auth-title">
        <div className="eyeline">MEMBER</div>
        <h1 id="auth-title">{signup ? "회원가입" : "로그인"}</h1>
        <p className={styles.intro}>
          {signup
            ? "이메일로 일반회원 계정을 만드세요."
            : "MotionBook 계정으로 로그인해 주세요."}
        </p>
        {!signup && location.state?.passwordChanged && (
          <p className={styles.notice} role="status">
            비밀번호를 변경했어요. 새 비밀번호로 다시 로그인해 주세요.
          </p>
        )}
        {!signup && location.state?.registered && (
          <p className={styles.notice} role="status">
            회원가입이 완료되었습니다. 로그인해 주세요.
          </p>
        )}
        {loading && <p role="status">로그인 상태를 확인하고 있습니다.</p>}
        {!signup && notice && (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}
        <form className={styles.form} onSubmit={submit}>
          <fieldset disabled={busy || loading}>
            <label>
              이메일
              <input
                name="email"
                type="email"
                autoComplete="username"
                value={email}
                maxLength={254}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <label>
              비밀번호
              <input
                name="password"
                type="password"
                autoComplete={signup ? "new-password" : "current-password"}
                value={password}
                minLength={signup ? 8 : undefined}
                maxLength={128}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>
            {signup && (
              <>
                <p className={styles.hint}>
                  비밀번호는 8~128자로 입력해 주세요.
                </p>
                <label>
                  비밀번호 확인
                  <input
                    name="confirmation"
                    type="password"
                    autoComplete="new-password"
                    value={confirmation}
                    maxLength={128}
                    onChange={(event) => setConfirmation(event.target.value)}
                    required
                  />
                </label>
              </>
            )}
            {(error || sessionError) && (
              <p className={styles.error} role="alert">
                {error || sessionError}
              </p>
            )}
            <button type="submit" className="button dark block">
              {busy ? "처리 중입니다…" : signup ? "가입하기" : "로그인"}
            </button>
          </fieldset>
        </form>
        <p className={styles.footer}>
          {signup ? "이미 계정이 있으신가요? " : "처음 방문하셨나요? "}
          <Link to={signup ? "/login" : "/signup"} state={{ from: returnPath }}>
            {signup ? "로그인" : "회원가입"}
          </Link>
        </p>
        <Link className="button light" to={loginCancelPath(returnPath)} replace>
          {signup ? "회원가입 취소" : "로그인 취소"}
        </Link>
      </section>
    </main>
  );
}
