import { useState } from "react";
import VideoManagePanel from "../components/videos/VideoManagePanel.jsx";
import PackageManager from "./PackageManager.jsx";
import SalesPanel from "./SalesPanel.jsx";
import "./Commerce.css";

export default function ExpertManagePage() {
  const [section, setSection] = useState("content");
  const [contentType, setContentType] = useState("video");

  return (
    <main className="shell commerce-page">
      <header className="commerce-center-header">
        <h1>전문가 콘텐츠 센터</h1>
        <p className="commerce-muted">
          영상 등록부터 패키지 구성과 판매까지 한곳에서 관리합니다.
        </p>
      </header>

      <nav className="commerce-tabs" aria-label="콘텐츠 센터 메뉴">
        <button
          type="button"
          aria-pressed={section === "content"}
          onClick={() => setSection("content")}
        >
          콘텐츠 관리
        </button>
        <button
          type="button"
          aria-pressed={section === "sales"}
          onClick={() => setSection("sales")}
        >
          판매 내역
        </button>
      </nav>

      {section === "content" ? (
        <section aria-label="콘텐츠 관리">
          <div
            className="commerce-content-tabs"
            role="group"
            aria-label="콘텐츠 유형"
          >
            <button
              type="button"
              aria-pressed={contentType === "video"}
              onClick={() => setContentType("video")}
            >
              단일 영상
            </button>
            <button
              type="button"
              aria-pressed={contentType === "package"}
              onClick={() => setContentType("package")}
            >
              패키지
            </button>
          </div>
          <div hidden={contentType !== "video"}>
            <VideoManagePanel />
          </div>
          {contentType === "package" && <PackageManager />}
        </section>
      ) : (
        <SalesPanel />
      )}
    </main>
  );
}
