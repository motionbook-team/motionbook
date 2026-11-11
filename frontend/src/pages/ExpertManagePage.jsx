import VideoManagePanel from "../components/videos/VideoManagePanel.jsx";

/**
 * 전문가가 기준 영상을 등록하고 관리하는 작업 공간입니다.
 * 기존의 메모리 기반 시연 등록폼은 실제 영상 등록 기능과 혼동되지 않도록 제외했습니다.
 * 회원 프로필 화면은 유제훈 담당 영역이므로 여기서 임의로 구현하지 않습니다.
 */
export default function ExpertManagePage() {
  return (
    <main className="shell">
      <VideoManagePanel />
    </main>
  );
}
