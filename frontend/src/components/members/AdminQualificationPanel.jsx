import { useEffect, useId, useRef, useState } from "react";
import { useAuth } from "../../context/authContext.js";
import { adminMemberApi } from "../../services/adminMembers.js";
import styles from "../../pages/AuthPage.module.css";
import qualificationStyles from "./AdminQualificationPanel.module.css";

const statusLabels = {
  NONE: "자격 없음",
  ACTIVE: "활동 가능",
  REVOKED: "자격 취소됨",
};

export function AdminQualificationPanel({ member }) {
  const { expire, refresh } = useAuth();
  const labelId = useId();
  const request = useRef(null);
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const [error, setError] = useState("");
  const status = revoked ? "REVOKED" : member.qualificationStatus;

  useEffect(() => () => request.current?.abort(), []);

  async function submit(event) {
    event.preventDefault();
    if (status !== "ACTIVE" || request.current) return;
    const value = reason.trim();
    setError("");
    if (!value || [...value].length > 500) {
      setError("취소 사유를 1~500자로 입력해 주세요.");
      return;
    }
    if (!confirming) {
      setConfirming(true);
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    try {
      const result = await adminMemberApi.revokeQualification(
        member.memberId,
        value,
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      if (result.memberId !== member.memberId || result.status !== "REVOKED") {
        setError(
          "처리 결과를 확인하지 못했습니다. 새로고침 후 자격 상태를 확인해 주세요.",
        );
        return;
      }
      setRevoked(true);
      setReason("");
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure.status === 401) expire();
      if (failure.status === 403) refresh({ silent: true });
      setError(failure.message);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) {
        setPending(false);
        setConfirming(false);
      }
    }
  }

  return (
    <section aria-labelledby={labelId}>
      <h2 id={labelId}>전문가 자격</h2>
      <dl className={styles.details}>
        <div>
          <dt>현재 자격 상태</dt>
          <dd>{statusLabels[status] ?? "상태 확인 불가"}</dd>
        </div>
      </dl>
      {revoked && <p role="status">전문가 자격을 취소했습니다.</p>}
      {status === "ACTIVE" && (
        <form className={styles.form} onSubmit={submit} noValidate>
          <fieldset disabled={pending}>
            <label>
              취소 사유
              <textarea
                className={qualificationStyles.reason}
                rows={3}
                required
                value={reason}
                readOnly={confirming}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            {confirming && (
              <p role="status">
                {member.email} 회원의 전문가 자격을 취소할까요? 기존 구매자의
                이용권은 유지됩니다.
              </p>
            )}
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            {pending && <p role="status">자격을 취소하고 있습니다.</p>}
            <div className={qualificationStyles.actions}>
              <button type="submit" className="button dark">
                {confirming ? "자격 취소 확정" : "자격 취소 검토"}
              </button>
              {confirming && (
                <button
                  type="button"
                  className="button"
                  onClick={() => setConfirming(false)}
                >
                  돌아가기
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
