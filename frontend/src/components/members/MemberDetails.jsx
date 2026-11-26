import { Link, useLocation } from "react-router";
import { memberLinks, memberRoleNames } from "../../pages/memberNavigation.js";
import styles from "../../pages/AuthPage.module.css";

export function MemberDetails({ member, createdAt }) {
  return (
    <dl className={styles.details}>
      <div>
        <dt>이메일</dt>
        <dd>{member.email}</dd>
      </div>
      <div>
        <dt>회원 유형</dt>
        <dd>{memberRoleNames[member.role] || member.role}</dd>
      </div>
      <div>
        <dt>회원 ID</dt>
        <dd>{member.memberId}</dd>
      </div>
      {createdAt && (
        <div>
          <dt>가입 시각</dt>
          <dd>
            <time dateTime={createdAt}>
              {new Date(createdAt).toLocaleString("ko-KR")}
            </time>
          </dd>
        </div>
      )}
    </dl>
  );
}

export function MemberLinks({ role, expertAccess, salesAccess }) {
  const { pathname } = useLocation();
  return (
    <nav className={styles.links} aria-label="계정 관련 메뉴">
      {memberLinks(role, expertAccess, salesAccess)
        .filter((link) => link.to !== pathname)
        .map((link) => (
          <Link key={link.to} to={link.to}>
            {link.label}
            <span aria-hidden="true"> ↗</span>
          </Link>
        ))}
      {pathname !== "/account" && <Link to="/account">내 계정</Link>}
    </nav>
  );
}
