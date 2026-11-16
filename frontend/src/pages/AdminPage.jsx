import AdminVideoPanel from "../components/videos/AdminVideoPanel.jsx";

/** Account login and role assignment are provided by the account/auth owner. */
export default function AdminPage() {
  return (
    <main className="shell inner-page">
      <div className="eyeline">Administration / Exercise taxonomy</div>
      <h1>관리자 화면</h1>
      <p className="lead">
        YOLO 검토를 통과한 영상에 DB 운동군과 운동명을 지정합니다. 회원·전문가
        계정 관리와 신고 처리는 별도 담당 기능입니다.
      </p>
      <div className="expert-grid">
        <AdminVideoPanel />
        <section className="expert-panel">
          <h2>전문가 관리</h2>
          <p>전문가 계정과 등록 상태 확인 영역 (별도 연동 예정)</p>
        </section>
        <section className="expert-panel">
          <h2>이용 관리</h2>
          <p>부적절한 이용 신고·처리 정책은 별도 협의가 필요합니다.</p>
        </section>
      </div>
    </main>
  );
}
