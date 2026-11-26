import { useState } from "react";
import { useSearchParams } from "react-router";
import ExpertProfileEditor from "../components/experts/ExpertProfileEditor.jsx";
import VideoManagePanel from "../components/videos/VideoManagePanel.jsx";
import PackageManager from "./PackageManager.jsx";
import SalesPanel from "./SalesPanel.jsx";
import MyContentsPage from "./MyContentsPage.jsx";
import ContentStudioHero from "../components/videos/ContentStudioHero.jsx";
import { expertCenterTabs } from "./memberNavigation.js";
import "./Commerce.css";

export default function ExpertManagePage({ initialSection = "content" }) {
  const [params, setParams] = useSearchParams();
  const selectedTab = params.get("tab");
  const section = expertCenterTabs.includes(selectedTab)
    ? selectedTab
    : initialSection;
  const [packageMode, setPackageMode] = useState(false);

  function setSection(tab) {
    setParams(tab === initialSection ? {} : { tab });
  }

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
          aria-pressed={section === "videos"}
          onClick={() => setSection("videos")}
        >
          내 콘텐츠
        </button>
        <button
          type="button"
          aria-pressed={section === "sales"}
          onClick={() => setSection("sales")}
        >
          판매 내역
        </button>
        <button
          type="button"
          aria-pressed={section === "profile"}
          onClick={() => setSection("profile")}
        >
          공개 프로필
        </button>
      </nav>

      {section !== "profile" && <ContentStudioHero />}
      {section === "profile" && <ExpertProfileEditor />}

      <section hidden={section !== "content"} aria-label="콘텐츠 관리">
        <div hidden={section !== "content"}>
          <label className="commerce-package-toggle">
            <input
              type="checkbox"
              checked={packageMode}
              onChange={(event) => setPackageMode(event.target.checked)}
            />
            <span>
              <strong>패키지 상품으로 등록</strong>
              <small>여러 영상을 하나의 상품으로 묶어 판매합니다.</small>
            </span>
          </label>
        </div>
        <div hidden={packageMode}>
          <VideoManagePanel activeView="register" />
        </div>
        <div hidden={section !== "content" || !packageMode}>
          <PackageManager />
        </div>
      </section>
      {section === "videos" && <MyContentsPage />}
      {section === "sales" && <SalesPanel />}
    </main>
  );
}
