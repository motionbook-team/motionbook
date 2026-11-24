import { useEffect, useState } from "react";
import { authApi } from "../../services/auth.js";

export default function useExpertAccess(member) {
  const [response, setResponse] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const current =
    response?.member === member && response?.attempt === attempt
      ? response
      : null;

  useEffect(() => {
    if (!member) return;
    const abort = new AbortController();
    authApi
      .account("expert", { signal: abort.signal })
      .then((account) => {
        if (abort.signal.aborted) return;
        if (account?.memberId !== member.memberId) {
          setResponse({
            member,
            attempt,
            error: "현재 계정의 전문가 권한을 확인하지 못했습니다.",
          });
          return;
        }
        setResponse({ member, attempt, allowed: true });
      })
      .catch((failure) => {
        if (abort.signal.aborted) return;
        setResponse({
          member,
          attempt,
          ...(failure.status === 403
            ? { allowed: false }
            : {
                error: "전문가 권한을 확인하지 못했습니다. 다시 시도해 주세요.",
              }),
        });
      });
    return () => abort.abort();
  }, [member, attempt]);

  return {
    allowed: current?.allowed === true,
    loading: Boolean(member && !current),
    error: current?.error,
    retry: () => setAttempt((value) => value + 1),
  };
}
