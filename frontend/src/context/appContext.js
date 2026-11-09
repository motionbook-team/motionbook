import { createContext, useContext } from "react";

// Provider 컴포넌트와 훅을 파일로 분리해 개발 중 빠른 새로고침이 안정적으로 동작하도록 합니다.
export const AppContext = createContext(null);

/** 공통 상태를 읽는 전용 훅. Provider가 없으면 명확한 오류를 발생시킵니다. */
export function useApp() {
  const context = useContext(AppContext);
  if (!context)
    throw new Error("useApp는 AppProvider 내부에서만 사용할 수 있습니다.");
  return context;
}
