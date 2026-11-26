import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router";
import { useAuth } from "./authContext.js";
import { ExpertQualificationContext } from "./expertQualificationContext.js";
import { expertApplicationApi } from "../services/expertApplications.js";

const pendingRefreshMs = 10_000;

export default function ExpertQualificationProvider({ children }) {
  const { member, expire } = useAuth();
  const { pathname } = useLocation();
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    if (!member) return;
    const abort = new AbortController();

    async function read() {
      try {
        const data = await expertApplicationApi.summary(abort.signal);
        if (abort.signal.aborted) return;
        setResult({ member, data });
        if (data.latestApplication?.status === "PENDING") {
          const cancel = () => window.clearTimeout(timer);
          const timer = window.setTimeout(() => {
            abort.signal.removeEventListener("abort", cancel);
            if (!document.hidden) read();
          }, pendingRefreshMs);
          abort.signal.addEventListener("abort", cancel, { once: true });
        }
      } catch (error) {
        if (abort.signal.aborted) return;
        if (error.status === 401) expire();
        else setResult({ member, error });
      }
    }

    function visible() {
      if (!document.hidden) refresh();
    }

    read();
    document.addEventListener("visibilitychange", visible);
    return () => {
      abort.abort();
      document.removeEventListener("visibilitychange", visible);
    };
  }, [attempt, expire, member, pathname, refresh]);

  const current = result?.member === member ? result : null;
  return (
    <ExpertQualificationContext.Provider
      value={{
        summary: current?.data,
        error: current?.error,
        loading: Boolean(member && !current),
        refresh,
      }}
    >
      {children}
    </ExpertQualificationContext.Provider>
  );
}
