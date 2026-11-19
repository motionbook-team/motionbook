import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useApp } from "../../context/appContext.js";
import { useAuth } from "../../context/authContext.js";
import { memberRoleNames } from "../../pages/memberNavigation.js";

const previews = [
  ["user", "사용자 시연"],
  ["expert", "전문가 시연"],
  ["admin", "운영자 시연"],
];

export default function SiteHeader() {
  const { role, SetRole, go } = useApp();
  const { member, loading } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);

  // 시연용 역할 선택은 비로그인 화면에만 표시하고 실제 계정 권한은 바꾸지 않습니다.
  const previewRole = pathname.startsWith("/expert/")
    ? "expert"
    : pathname.startsWith("/admin")
      ? "admin"
      : role;
  const activeRole = member ? member.role.toLowerCase() : previewRole;

  function page(name) {
    setMenu(false);
    go(name);
  }

  function path(to) {
    setMenu(false);
    navigate(to);
  }

  function preview(next) {
    SetRole(next);
    page(
      next === "user" ? "home" : next === "expert" ? "expert-manage" : "admin",
    );
  }

  return (
    <header>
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
        {member ? (
          <span className="fineprint header-account-label" role="status">
            {memberRoleNames[member.role] || member.role} 계정
          </span>
        ) : (
          !loading && (
            <div className="role-switch" aria-label="시연용 화면 미리보기">
              {previews.map(([key, label]) => (
                <button
                  key={key}
                  className={activeRole === key ? "active" : ""}
                  aria-pressed={activeRole === key}
                  onClick={() => preview(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )
        )}
        <nav className={menu ? "open" : ""} aria-label="주 메뉴">
          {activeRole === "expert" ? (
            <>
              {member && (
                <button onClick={() => path("/expert/account")}>
                  전문가 개인 페이지
                </button>
              )}
              <button onClick={() => page("expert-manage")}>영상 관리</button>
              <button onClick={() => page("experts")}>전문가 찾기</button>
              <button onClick={() => path("/packages")}>운동 패키지</button>
              <button onClick={() => page("library")}>라이브러리</button>
            </>
          ) : activeRole === "admin" ? (
            <>
              {member && (
                <>
                  <button onClick={() => path("/admin/account")}>
                    관리자 개인 페이지
                  </button>
                  <button onClick={() => path("/admin/members")}>
                    회원 조회
                  </button>
                </>
              )}
              <button onClick={() => path("/expert/manage")}>
                영상·패키지 관리
              </button>
              <button onClick={() => page("admin")}>영상 관리</button>
            </>
          ) : (
            <>
              <button onClick={() => page("home")}>홈</button>
              <button onClick={() => path("/packages")}>운동 패키지</button>
              <button onClick={() => page("library")}>라이브러리</button>
              <button onClick={() => page("experts")}>전문가 찾기</button>
              <button onClick={() => page("studio")}>자세 분석 시연</button>
              {member && (
                <button onClick={() => path("/my-learning")}>내 학습실</button>
              )}
              <button onClick={() => page("history")}>내 기록</button>
              <button onClick={() => path("/mypage")}>마이페이지</button>
            </>
          )}
        </nav>
        <button
          className="nav-action"
          disabled={loading}
          onClick={() => path(member ? "/account" : "/login")}
        >
          {loading ? "확인 중…" : member ? "내 계정" : "로그인 하기"} ↗
        </button>
        <button
          className="mobile-toggle"
          aria-label={menu ? "메뉴 닫기" : "메뉴 열기"}
          aria-expanded={menu}
          onClick={() => setMenu((open) => !open)}
        >
          ☰
        </button>
      </div>
    </header>
  );
}
