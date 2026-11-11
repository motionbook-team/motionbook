import AdminVideoPanel from "../components/videos/AdminVideoPanel.jsx";

/**
 * 운영자 화면: 회원·영상·신고 관리 기능이 연결될 위치입니다. 현재는 안내용 화면입니다.
 * 이 페이지는 다른 팀원의 서비스 코드를 직접 수정하지 않고 API를 통해 연결하도록 분리했습니다.
 */
export default function AdminPage() {
  return (
    <main className="shell inner-page">
      <div className="eyeline">Administration / Proposal</div>
      <h1>관리자 화면</h1>
      <p className="lead">
        동작 영상 관리는 서버와 연결되어 있습니다. 회원·신고 관리 및 운영자 로그인은 추후 연동합니다.
      </p>
      <div className="expert-grid">
        <AdminVideoPanel />
        <section className="expert-panel">
          <h2>전문가 관리</h2>
          <p>전문가 계정과 등록 상태 확인 영역 (연동 예정)</p>
        </section>

        <section className="expert-panel">
          <h2>이용 관리</h2>
          <p>부적절한 이용 신고·처리 정책은 추후 협의가 필요합니다.</p>
        </section>
      </div>
    </main>
  );
}