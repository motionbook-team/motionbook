import { useEffect, useRef, useState } from "react";
import { AppContext } from "./appContext.js";
import { useNavigate } from "react-router";
import { exercises, initialExperts, photos } from "../data/demoData.js";
import { exerciseApi } from "../services/exercises.js";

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
  const [serverExercises, setServerExercises] = useState(null);
  const [exerciseError, setExerciseError] = useState("");

  // 첫 화면에서 서버의 운동 3종을 받아와 기존 카드에 연결합니다.
  // 화면 디자인용 사진과 촬영 안내는 그대로 두고 운동 이름·설명만 서버에서 가져옵니다.
  useEffect(() => {
    exerciseApi
      .list()
      .then((received) => {
        const mapped = received
          .map((e) => {
            const local = exercises.find((x) => x.code === e.exerciseId);
            return local
              ? { ...local, name: e.name, desc: e.description }
              : null;
          })
          .filter(Boolean);
        // 응답에 정의된 운동 코드가 하나도 없으면 빈 화면 대신 시연 목록을 유지합니다.
        if (mapped.length === 0) {
          setExerciseError(
            "서버 운동 목록이 비어 있어 예시 정보를 표시합니다.",
          );
          return;
        }
        setServerExercises(mapped);
        setExerciseError("");
      })
      .catch(() =>
        setExerciseError(
          "운동 목록 서버에 연결할 수 없습니다. 예시 정보를 표시합니다.",
        ),
      );
  }, []);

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
  }

  /**
   * 화면 이동을 한곳에 모읍니다.
   * HashRouter를 사용하므로 단일 HTML(file://) 미리보기에서도 페이지 이동이 됩니다.
   * 운동/전문가 상세에는 URL에 식별자를 기록해 새로고침과 공유 링크를 지원합니다.
   */
  function go(page, targetId) {
    if (page === "detail") {
      // URL에는 서버에서 사용하는 공통 운동 코드(PUSHUP/SQUAT/PLANK)를 기록합니다.
      // 기존 숫자 링크도 열리도록 숫자·문자 운동 ID를 모두 받아들입니다.
      const requested = targetId ?? id;
      const chosen =
        data.find(
          (exercise) =>
            exercise.code === requested || exercise.id === Number(requested),
        ) ?? data[0];
      I(chosen.id);
      navigate("/exercises/" + chosen.code);
    } else if (page === "expert-detail") {
      const nextExpertId = targetId ?? expertId;
      E(nextExpertId);
      navigate("/experts/" + nextExpertId);
    } else {
      const paths = {
        home: "/",
        library: "/library",
        studio: "/studio",
        precision: "/studio",
        report: "/report",
        experts: "/experts",
        "expert-manage": "/expert/manage",
        admin: "/mypage#admin",
        history: "/history",
      };
      if (targetId !== undefined) I(targetId);
      navigate(paths[page] ?? "/");
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  const data = serverExercises ?? exercises;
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
        exerciseError,
        libraryLive: serverExercises !== null,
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
