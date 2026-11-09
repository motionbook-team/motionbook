import { useEffect, useRef, useState } from "react";
import { AppContext } from "./appContext.js";
import { useNavigate } from "react-router";
import { exercises, initialExperts, photos } from "../data/demoData.js";

/**
 * 시연용 전역 화면 상태.
 *
 * - 사용자가 촬영한 File과 object URL은 결과 화면으로 이동한 뒤에도 유지해야
 *   하므로 최상단에서 관리합니다.
 * - 서버 데이터 연동 후에는 experts 등을 API 조회로 교체합니다.
 * - 이 Context는 인증·결제 권한을 검증하지 않습니다. 역할 전환은 UI 미리보기입니다.
 */
export function AppProvider({ children }) {
  const navigate = useNavigate();
  const [role, SetRole] = useState("user");
  const [id, I] = useState(0);
  const [file, F] = useState(null);
  const [videoUrl, SetVideoUrl] = useState(null);
  const [expertId, E] = useState(1);
  const [experts, SetExperts] = useState(initialExperts);

  const videoUrlRef = useRef(null);

  // 선택 영상을 교체하거나 앱을 닫을 때 object URL을 해제해 메모리 누수를 방지합니다.
  useEffect(
    () => () => {
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    },
    [],
  );

  function chooseFile(nextFile) {
    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    const nextUrl = nextFile ? URL.createObjectURL(nextFile) : null;
    videoUrlRef.current = nextUrl;
    SetVideoUrl(nextUrl);
    F(nextFile);
    R(false);
  }

  /**
   * 화면 이동을 한곳에 모읍니다.
   * HashRouter를 사용하므로 단일 HTML(file://) 미리보기에서도 페이지 이동이 됩니다.
   * 운동/전문가 상세에는 URL에 식별자를 기록해 새로고침과 공유 링크를 지원합니다.
   */
  function go(page, targetId) {
    if (page === "detail") {
      const exerciseId = targetId ?? id;
      I(exerciseId);
      navigate("/exercises/" + exerciseId);
    } else if (page === "expert-detail") {
      const nextExpertId = targetId ?? expertId;
      E(nextExpertId);
      navigate("/experts/" + nextExpertId);
    } else {
      const paths = {
        home: "/",
        library: "/library",
        studio: "/studio",
        report: "/report",
        experts: "/experts",
        "expert-manage": "/expert/manage",
        admin: "/admin",
        history: "/history",
      };
      if (targetId !== undefined) I(targetId);
      navigate(paths[page] ?? "/");
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  const data = exercises;
  const item = data.find((exercise) => exercise.id === Number(id)) ?? data[0];
  const expert =
    experts.find((person) => person.id === Number(expertId)) ?? experts[0];

  return (
    <AppContext.Provider
      value={{
        role,
        SetRole,
        id,
        I,
        data,
        item,
        photos,
        file,
        videoUrl,
        chooseFile,
        expertId,
        E,
        expert,
        experts,
        SetExperts,
        go,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}
