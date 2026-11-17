import { useState } from "react";
import VideoManagePanel from "../components/videos/VideoManagePanel.jsx";
import BulkUploadPage from "./BulkUploadPage.jsx";
import PackageManager from "./PackageManager.jsx";
import SalesPanel from "./SalesPanel.jsx";
import "./Commerce.css";

export default function ExpertManagePage() {
  const [tab, setTab] = useState("bulk");
  return (
    <main className="shell commerce-page">
      <h1>전문가 콘텐츠 센터</h1>
      <p className="commerce-muted">
        운동 영상을 등록하고, 원하는 영상을 묶어 패키지로 판매할 수 있습니다.
      </p>
      <div
        className="commerce-tabs"
        role="group"
        aria-label="전문가 콘텐츠 관리"
      >
        <button
          type="button"
          aria-pressed={tab === "bulk"}
          onClick={() => setTab("bulk")}
        >
          영상 여러 개 등록
        </button>
        <button
          type="button"
          aria-pressed={tab === "videos"}
          onClick={() => setTab("videos")}
        >
          기존 영상 관리
        </button>
        <button
          type="button"
          aria-pressed={tab === "packages"}
          onClick={() => setTab("packages")}
        >
          패키지 관리
        </button>
        <button
          type="button"
          aria-pressed={tab === "sales"}
          onClick={() => setTab("sales")}
        >
          판매 내역
        </button>
      </div>
      {tab === "bulk" && <BulkUploadPage />}
      {tab === "videos" && <VideoManagePanel />}
      {tab === "packages" && <PackageManager />}
      {tab === "sales" && <SalesPanel />}
    </main>
  );
}
