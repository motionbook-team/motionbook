import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useApp } from "../../context/appContext.js";
import { useAuth } from "../../context/authContext.js";
import { useExpertQualification } from "../../context/expertQualificationContext.js";
import {
  expertApplicationsPath,
  memberWorkspaces,
} from "../../pages/memberNavigation.js";
import useLoginReturn from "../useLoginReturn.js";

const groups = [
  { key: "user", label: "사용자", entry: "/" },
  { key: "expert", label: "전문가", entry: "/expert/manage" },
  { key: "admin", label: "관리자", entry: "/admin" },
];

export default function SiteHeader() {
  const { role, SetRole, go } = useApp();
  const { member, loading } = useAuth();
  const { summary, loading: qualificationLoading } = useExpertQualification();
  const navigate = useNavigate();
  const login = useLoginReturn();
  const [menu, setMenu] = useState(false);
  const workspaces = memberWorkspaces(
    member?.role,
    summary?.qualificationStatus,
  );
  const permitted = groups.filter((group) => workspaces.includes(group.key));
  const activeRole = workspaces.includes(role) ? role : "user";

  useEffect(() => {
    if (activeRole !== role && (!member || !qualificationLoading))
      SetRole("user");
  }, [activeRole, member, qualificationLoading, role, SetRole]);

  function page(name) {
    setMenu(false);
    go(name);
  }
  function path(to) {
    setMenu(false);
    navigate(to);
  }
  function preview(next) {
    if (!workspaces.includes(next)) return;
    SetRole(next);
    path(groups.find((group) => group.key === next).entry);
  }

  const workspaceButtons = permitted.map(({ key, label }) => (
    <button
      key={key}
      type="button"
      className={activeRole === key ? "active" : ""}
      aria-pressed={activeRole === key}
      onClick={() => preview(key)}
    >
      {label}
    </button>
  ));

  return (
    <header className="site-header">
      <div className="shell header-inner">
        <button className="logo" onClick={() => page("home")}>
          <img
            src="/motionbook-logo-clear.png"
            alt="MotionBook"
            className="header-brand-image"
            width="360"
            height="65"
          />
        </button>
        {!loading && permitted.length > 1 && (
          <div
            className="role-switch"
            role="group"
            aria-label="권한별 화면 선택"
          >
            {workspaceButtons}
          </div>
        )}
        <nav
          id="site-primary-menu"
          className={menu ? "open" : ""}
          aria-label="주 메뉴"
        >
          {!loading && permitted.length > 1 && (
            <div
              className="role-switch mobile-workspaces"
              role="group"
              aria-label="권한별 화면 선택"
            >
              {workspaceButtons}
            </div>
          )}
          {activeRole === "expert" ? (
            <>
              {member && (
                <button onClick={() => path("/expert/account")}>
                  전문가 개인 페이지
                </button>
              )}
              <button onClick={() => page("expert-manage")}>
                전문가 콘텐츠 센터
              </button>
              <button onClick={() => page("experts")}>전문가 찾기</button>
              <button onClick={() => page("library")}>라이브러리</button>
            </>
          ) : activeRole === "admin" ? (
            <>
              <button onClick={() => path("/admin/account")}>
                관리자 개인 페이지
              </button>
              <button onClick={() => path("/admin/members")}>회원 조회</button>
              <button onClick={() => path(expertApplicationsPath)}>
                전문가 신청 심사
              </button>
              {summary?.qualificationStatus === "ACTIVE" && (
                <button onClick={() => path("/expert/manage")}>
                  전문가 콘텐츠 센터
                </button>
              )}
              <button onClick={() => page("admin")}>운영 관리</button>
            </>
          ) : (
            <>
              <button onClick={() => page("home")}>홈</button>
              <button onClick={() => page("library")}>라이브러리</button>
              <button onClick={() => page("experts")}>전문가 찾기</button>
              <button onClick={() => page("studio")}>자세 분석 시연</button>
              <button onClick={() => path("/mypage")}>마이페이지</button>
            </>
          )}
        </nav>
        <button
          className="nav-action"
          disabled={loading}
          onClick={() => {
            if (member) path("/account");
            else {
              setMenu(false);
              login();
            }
          }}
        >
          {loading ? "확인 중" : member ? "내 계정" : "로그인하기"} ↗
        </button>
        <button
          className="mobile-toggle"
          aria-label={menu ? "메뉴 닫기" : "메뉴 열기"}
          aria-controls="site-primary-menu"
          aria-expanded={menu}
          onClick={() => setMenu((open) => !open)}
        >
          ☰
        </button>
      </div>
    </header>
  );
}
