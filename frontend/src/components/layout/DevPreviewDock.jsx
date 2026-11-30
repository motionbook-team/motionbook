import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useApp } from "../../context/appContext.js";
import { useAuth } from "../../context/authContext.js";
import { useExpertQualification } from "../../context/expertQualificationContext.js";
import {
  expertApplicationsPath,
  memberWorkspaces,
} from "../../pages/memberNavigation.js";
import { isLocalPreviewHost } from "./devPreviewHost.js";
import "./DevPreviewDock.css";

const groups = {
  user: {
    label: "사용자",
    entry: "/",
    pages: [
      { label: "홈", to: "/" },
      { label: "운동 영상 둘러보기", to: "/library" },
      { label: "전문가 찾기", to: "/experts" },
      { label: "자세 분석 시연", to: "/studio" },
      { label: "내 분석 기록", to: "/history" },
      { label: "마이페이지", to: "/mypage" },
    ],
  },
  expert: {
    label: "전문가",
    entry: "/expert/manage",
    pages: [
      { label: "마이페이지", to: "/mypage" },
      { label: "전문가 콘텐츠 센터", to: "/expert/manage" },
      { label: "전문가 찾기", to: "/experts" },
      { label: "라이브러리", to: "/library" },
    ],
  },
  admin: {
    label: "운영자",
    entry: "/mypage#admin",
    pages: [
      { label: "마이페이지", to: "/mypage" },
      { label: "운영 관리", to: "/mypage#admin" },
      { label: "회원 조회", to: "/admin/members" },
      { label: "전문가 신청 심사", to: expertApplicationsPath },
      { label: "영상 분류", to: "/admin/videos" },
    ],
  },
};

export default function DevPreviewDock() {
  const { role, SetRole } = useApp();
  const { member } = useAuth();
  const { summary } = useExpertQualification();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const dockRef = useRef(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    function dismiss(event) {
      if (event.type === "keydown") {
        if (event.key === "Escape") setOpen(false);
      } else if (!dockRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", dismiss);
    document.addEventListener("pointerdown", dismiss);
    return () => {
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [open]);

  if (!isLocalPreviewHost()) return null;

  const allowed = memberWorkspaces(
    member?.role,
    summary?.qualificationStatus,
  ).map((key) => [key, groups[key]]);
  const selected = allowed.some(([key]) => key === role) ? role : "user";
  const current = groups[selected];

  function selectGroup(next) {
    if (!allowed.some(([key]) => key === next)) return;
    SetRole(next);
    navigate(groups[next].entry);
  }

  return (
    <aside
      className="dev-preview-dock"
      ref={dockRef}
      aria-label="개발용 시연 메뉴"
    >
      {open && (
        <section className="dev-preview-panel" id="dev-preview-panel">
          <div className="dev-preview-heading">
            <div>
              <span className="dev-preview-eyebrow">LOCAL PREVIEW</span>
              <h2>시연 화면 바로가기</h2>
            </div>
            <button
              type="button"
              className="dev-preview-close"
              onClick={() => setOpen(false)}
              aria-label="개발 메뉴 닫기"
            >
              ×
            </button>
          </div>
          <p className="dev-preview-help">
            화면 구성만 전환합니다. 실제 로그인 권한은 변경되지 않습니다.
          </p>
          <div
            className="dev-preview-groups"
            role="group"
            aria-label="시연 화면 선택"
          >
            {allowed.map(([key, group]) => (
              <button
                key={key}
                type="button"
                className={selected === key ? "selected" : ""}
                aria-pressed={selected === key}
                onClick={() => selectGroup(key)}
              >
                {group.label}
              </button>
            ))}
          </div>
          <div className="dev-preview-pages">
            <div className="dev-preview-section-title">
              {current.label} 페이지
            </div>
            {current.pages.map((page) => (
              <Link
                key={page.to}
                to={page.to}
                className={pathname === page.to ? "current" : ""}
                aria-current={pathname === page.to ? "page" : undefined}
                onClick={() => {
                  SetRole(selected);
                  setOpen(false);
                }}
              >
                <span>{page.label}</span>
                <span aria-hidden="true">↗</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      <button
        type="button"
        className="dev-preview-trigger"
        aria-controls={open ? "dev-preview-panel" : undefined}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="dev-preview-trigger-dot" aria-hidden="true" />
        개발 메뉴
        <span aria-hidden="true">{open ? "×" : "⌃"}</span>
      </button>
    </aside>
  );
}
