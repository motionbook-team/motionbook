import { memberRoleNames } from "../../pages/memberNavigation.js";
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
