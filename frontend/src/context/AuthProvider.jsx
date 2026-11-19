import { useCallback, useEffect, useRef, useState } from "react";
import { AuthContext } from "./authContext.js";
import { authApi } from "../services/auth.js";

export default function AuthProvider({ children }) {
  const [member, setMember] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const revision = useRef(0);
  const currentMember = useRef(null);
  const authMutation = useRef(null);

  const refresh = useCallback(async ({ signal } = {}) => {
    // A read must not supersede an in-flight login/logout that changes the session.
    if (authMutation.current !== null) return currentMember.current;
    const version = ++revision.current;
    try {
      const received = await authApi.me({ signal });
      if (!signal?.aborted && version === revision.current) {
        currentMember.current = received;
        setMember(received);
        setError("");
        setNotice("");
      }
      return received;
    } catch (failure) {
      if (!signal?.aborted && version === revision.current) {
        if (failure.status === 401 && currentMember.current) {
          setNotice("로그인 상태를 확인할 수 없습니다. 다시 로그인해 주세요.");
        }
        currentMember.current = null;
        setMember(null);
        setError(
          failure.status === 401
            ? ""
            : "회원 정보를 확인하지 못했습니다. 다시 시도해 주세요.",
        );
      }
      return null;
    } finally {
      if (!signal?.aborted && version === revision.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    // refresh changes React state only after the external request settles.
    // oxlint-disable-next-line react/set-state-in-effect
    refresh({ signal: abort.signal });
    function focus() {
      refresh({ silent: true });
    }
    window.addEventListener("focus", focus);
    return () => {
      abort.abort();
      revision.current += 1;
      window.removeEventListener("focus", focus);
    };
  }, [refresh]);

  const expire = useCallback(() => {
    revision.current += 1;
    currentMember.current = null;
    setMember(null);
    setLoading(false);
    setError("");
    setNotice("로그인 상태를 확인할 수 없습니다. 다시 로그인해 주세요.");
  }, []);

  async function login(credentials) {
    const version = ++revision.current;
    authMutation.current = version;
    try {
      const received = await authApi.login(credentials);
      if (version === revision.current) {
        currentMember.current = received;
        setMember(received);
        setError("");
        setNotice("");
      }
      return received;
    } finally {
      if (authMutation.current === version) authMutation.current = null;
      if (version === revision.current) setLoading(false);
    }
  }

  async function logout() {
    const version = ++revision.current;
    authMutation.current = version;
    try {
      await authApi.logout();
      if (version === revision.current) {
        currentMember.current = null;
        setMember(null);
        setError("");
        setNotice("");
      }
    } finally {
      if (authMutation.current === version) authMutation.current = null;
      if (version === revision.current) setLoading(false);
    }
  }

  return (
    <AuthContext.Provider
      value={{ member, loading, error, notice, refresh, expire, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}
