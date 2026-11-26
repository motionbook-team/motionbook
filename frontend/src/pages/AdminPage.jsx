import { Link } from "react-router";
import AdminVideoPanel from "../components/videos/AdminVideoPanel.jsx";
import { expertApplicationsPath } from "./memberNavigation.js";

/** Account login and role assignment are provided by the account/auth owner. */
export default function AdminPage() {
  return (
    <main className="shell inner-page">
      <div className="eyeline">Administration / Exercise taxonomy</div>
      <h1>관리자 화면</h1>
      <p className="lead">
        운동 분류, 전문가 신청 심사, 회원 조회를 관리합니다.
      </p>
      <div className="expert-grid">
        <section className="expert-panel">
          <h2>전문가 신청 심사</h2>
          <p>대기 중인 신청을 확인하고 승인하거나 거절할 수 있습니다.</p>
          <Link className="button" to={expertApplicationsPath}>
            심사 대기 목록
          </Link>
        </section>
        <section className="expert-panel">
          <h2>회원 조회</h2>
          <p>회원 정보와 현재 전문가 자격을 확인할 수 있습니다.</p>
          <Link className="button" to="/admin/members">
            회원 목록
          </Link>
        </section>
        <AdminVideoPanel />
      </div>
    </main>
  );
}
