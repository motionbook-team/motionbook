import AdminVideoPanel from "../components/videos/AdminVideoPanel.jsx";

export default function AdminVideoClassificationPage() {
  return (
    <main className="shell inner-page admin-video-classification-page">
      <div className="eyeline">Administration / Video classification</div>
      <h1>영상 분류</h1>
      <p className="lead">
        검토 대기 영상을 확인하고 운동군과 운동명을 확정합니다.
      </p>
      <AdminVideoPanel />
    </main>
  );
}
