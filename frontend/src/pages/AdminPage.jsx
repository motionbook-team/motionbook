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
        회의에서 제안된 관리자 기능의 시연용 화면입니다. 실제 계정·상품 심사 및
        운영 권한은 아직 정의되지 않았습니다.
      </p>
      <div className="expert-grid">
        <section className="expert-panel">
          <h2>전문가 관리</h2>
          <p>전문가 계정과 등록 상태 확인 영역 (연동 예정)</p>
        </section>
        <section className="expert-panel">
          <h2>기준 영상 관리</h2>
          <p>등록 영상과 상품 정보 확인 영역 (연동 예정)</p>
        </section>
        <section className="expert-panel">
          <h2>이용 관리</h2>
          <p>부적절한 이용 신고·처리 정책은 추후 협의가 필요합니다.</p>
        </section>
      </div>
    </main>
  );
}
