import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useApp } from "../../context/appContext.js";
import { useAuth } from "../../context/authContext.js";

// 현재는 권한별 메뉴 UI 시연입니다. 실제 역할 검사는 서버 인증이 연결된 뒤 추가합니다.
const roles = [
  ["user", "사용자용"],
  ["expert", "전문가용"],
  ["admin", "운영자용"],
];

export default function SiteHeader() {
  const { role, SetRole, go } = useApp();
  const { member, loading } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // 주소로 전문가/관리자 화면에 직접 들어와도 상단 역할 표시가 정확해야 합니다.
  const activeRole =
    pathname === "/expert/manage"
      ? "expert"
      : pathname === "/admin"
        ? "admin"
        : role;
  const [menu, M] = useState(false);

  // 다른 화면으로 이동하면 모바일 메뉴도 닫습니다.
  function navigateTo(page) {
    M(false);
    go(page);
  }

  function changeRole(nextRole) {
    SetRole(nextRole);
    navigateTo(
      nextRole === "user"
        ? "home"
        : nextRole === "expert"
          ? "expert-manage"
          : "admin",
    );
  }

  return (
    <header>
      <div className="shell header-inner">
        <button className="logo" onClick={() => navigateTo("home")}>
          m<span>.</span> <b>Motion to Motion</b>
        </button>
        <div className="role-switch" aria-label="화면 유형 선택">
          {roles.map(([key, label]) => (
            <button
              key={key}
              className={activeRole === key ? "active" : ""}
              aria-pressed={activeRole === key}
              onClick={() => changeRole(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <nav className={menu ? "open" : ""} aria-label="주 메뉴">
          {activeRole === "user" ? (
            <>
              <button onClick={() => navigateTo("home")}>홈</button>
              <button onClick={() => navigateTo("library")}>라이브러리</button>
              <button onClick={() => navigateTo("experts")}>전문가 찾기</button>
              <button onClick={() => navigateTo("studio")}>동작 분석</button>
              <button onClick={() => navigateTo("history")}>내 기록</button>
            </>
          ) : activeRole === "expert" ? (
            <>
              <button onClick={() => navigateTo("expert-manage")}>
                프로필·영상 관리
              </button>
              <button onClick={() => navigateTo("experts")}>
                공개 프로필 보기
              </button>
            </>
          ) : (
            <button onClick={() => navigateTo("admin")}>운영 대시보드</button>
          )}
        </nav>
        <button
          className="nav-action"
          disabled={activeRole === "user" && loading}
          onClick={() => {
            if (activeRole === "user") {
              M(false);
              navigate(member ? "/account" : "/login");
            } else {
              navigateTo(activeRole === "expert" ? "expert-manage" : "admin");
            }
          }}
        >
          {activeRole === "user"
            ? loading
              ? "확인 중…"
              : member
                ? "내 계정"
                : "로그인 하기"
            : activeRole === "expert"
              ? "영상 관리"
              : "운영 관리"}
          　↗
        </button>
        <button
          className="mobile-toggle"
          aria-label="메뉴 열기"
          aria-expanded={menu}
          onClick={() => M(!menu)}
        >
          ☰
        </button>
      </div>
    </header>
  );
}
