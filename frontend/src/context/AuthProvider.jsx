import { useEffect, useRef, useState } from "react";
import { AuthContext } from "./authContext.js";
import { authApi } from "../services/auth.js";

export default function AuthProvider({ children }) {
  const [member, setMember] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const revision = useRef(0);

  useEffect(() => {
    const abort = new AbortController();
    const requestRevision = revision.current;
    authApi
      .me({ signal: abort.signal })
      .then((current) => {
        if (!abort.signal.aborted && requestRevision === revision.current) {
          setMember(current);
          setError("");
        }
      })
      .catch((failure) => {
        if (!abort.signal.aborted && requestRevision === revision.current) {
          setMember(null);
          setError(
            failure.status === 401
              ? ""
              : "로그인 상태를 확인하지 못했습니다. 다시 로그인해 주세요.",
          );
        }
      })
      .finally(() => {
        if (!abort.signal.aborted && requestRevision === revision.current)
          setLoading(false);
      });
    return () => abort.abort();
  }, []);

  async function login(credentials) {
    const requestRevision = ++revision.current;
    try {
      const current = await authApi.login(credentials);
      if (requestRevision === revision.current) {
        setMember(current);
        setError("");
      }
      return current;
    } finally {
      if (requestRevision === revision.current) setLoading(false);
    }
  }

  async function logout() {
    const requestRevision = ++revision.current;
    try {
      await authApi.logout();
      if (requestRevision === revision.current) {
        setMember(null);
        setError("");
      }
    } finally {
      if (requestRevision === revision.current) setLoading(false);
    }
  }

  return (
    <AuthContext.Provider value={{ member, loading, error, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
