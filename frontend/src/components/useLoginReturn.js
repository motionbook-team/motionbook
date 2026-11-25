import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";
import { useAuth } from "../context/authContext.js";
import { memberReturnPath } from "../pages/memberNavigation.js";

export default function useLoginReturn() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { expire } = useAuth();

  return useCallback(
    ({ expired = false, from = pathname + search } = {}) => {
      if (expired) expire();
      navigate("/login", {
        replace: expired,
        state: { from: memberReturnPath(from) },
      });
    },
    [expire, navigate, pathname, search],
  );
}
