import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useApp } from "../../context/appContext.js";
import { useAuth } from "../../context/authContext.js";

const groups = [
  { key: "user", label: "사용자 시연", entry: "/" },
  { key: "expert", label: "전문가 시연", entry: "/expert/manage" },
  { key: "admin", label: "운영자 시연", entry: "/admin" },
];
const roleLevels = { USER: 0, EXPERT: 1, ADMIN: 2 };

export default function SiteHeader() {
  const { role, SetRole, go } = useApp();
  const { member, loading } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);
  const permitted = groups.slice(0, (roleLevels[member?.role] ?? 0) + 1);
  const activeRole = permitted.some((group) => group.key === role)
    ? role
    : "user";

  useEffect(() => {
    if (!permitted.some((group) => group.key === role)) SetRole("user");
  }, [member?.role, role, SetRole]);

  function page(name) {
    setMenu(false);
    go(name);
  }
  function path(to) {
    setMenu(false);
    navigate(to);
  }
  function preview(next) {
    if (!permitted.some((group) => group.key === next)) return;
    SetRole(next);
    path(groups.find((group) => group.key === next).entry);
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
        {!loading && (
          <div className="role-switch" aria-label="권한별 화면 선택">
            {permitted.map(({ key, label }) => (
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
              <button onClick={() => page("library")}>라이브러리</button>
            </>
          ) : activeRole === "admin" ? (
            <>
              <button onClick={() => path("/admin/account")}>
                관리자 개인 페이지
              </button>
              <button onClick={() => path("/admin/members")}>회원 조회</button>
              <button onClick={() => path("/expert/manage")}>
                영상·패키지 관리
              </button>
              <button onClick={() => page("admin")}>영상 관리</button>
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
          onClick={() => path(member ? "/account" : "/login")}
        >
          {loading ? "확인 중" : member ? "내 계정" : "로그인하기"} ↗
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
