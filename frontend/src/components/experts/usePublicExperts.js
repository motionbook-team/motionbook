import { useEffect, useState } from "react";
import { expertProfileApi } from "../../services/expertProfiles.js";

export default function usePublicExperts(query = "", page = 0, size = 20) {
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState(null);
  const key = JSON.stringify([query, page, size, attempt]);

  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(
      () => {
        expertProfileApi
          .list({ query, page, size }, abort.signal)
          .then((data) => {
            if (!abort.signal.aborted) setResponse({ key, data });
          })
          .catch((error) => {
            if (!abort.signal.aborted) setResponse({ key, error });
          });
      },
      query ? 180 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [key, query, page, size]);

  const current = response?.key === key ? response : null;
  return {
    items: current?.data?.items ?? [],
    hasMore: current?.data?.hasMore ?? false,
    loading: current === null,
    error: current?.error,
    retry: () => setAttempt((value) => value + 1),
  };
}
