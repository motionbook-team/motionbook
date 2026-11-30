import { Link } from "react-router";

export default function LoginRequiredNotice({
  description,
  error,
  returnPath,
}) {
  return (
    <div className="empty login-required-notice">
      <h2>{"로그인이 필요합니다."}</h2>
      {error && <p role="alert">{error}</p>}
      <p>{description}</p>
      <Link className="button dark" to="/login" state={{ from: returnPath }}>
        {"로그인 ↗"}
      </Link>
    </div>
  );
}
