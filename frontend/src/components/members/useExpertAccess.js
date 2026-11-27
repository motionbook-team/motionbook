import { useEffect, useState } from "react";
import { authApi } from "../../services/auth.js";

export default function useExpertAccess(member) {
  const [response, setResponse] = useState(null);
  const [attempt, setAttempt] = useState(0);
  // MemberGate resets this hook on identity changes. A fresh member object
  // still triggers a server check without discarding the current form.
  const current =
    member &&
    response?.memberId === member.memberId &&
    response?.attempt === attempt
      ? response
      : null;

  useEffect(() => {
    if (!member) return;
    const { memberId } = member;
    const abort = new AbortController();
    authApi
      .account("expert", { signal: abort.signal })
      .then((account) => {
        if (abort.signal.aborted) return;
        if (account?.memberId !== memberId) {
          setResponse({
            memberId,
            attempt,
            error: "현재 계정의 전문가 권한을 확인하지 못했습니다.",
          });
          return;
        }
        setResponse({ memberId, attempt, allowed: true });
      })
      .catch((failure) => {
        if (abort.signal.aborted) return;
        setResponse({
          memberId,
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
