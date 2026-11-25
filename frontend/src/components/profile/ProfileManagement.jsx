import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "../../context/authContext.js";
import {
  profileApi,
  nicknameError,
  imageError,
  passwordError,
  profileError,
} from "../../services/profile.js";
import styles from "./ProfileManagement.module.css";

export default function ProfileManagement({ member }) {
  const { refresh, expire } = useAuth();
  const navigate = useNavigate();
  const [nickname, setNickname] = useState(member.nickname ?? "");
  const [file, setFile] = useState(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const running = useRef(false);
  const fileInput = useRef(null);
  async function change(kind, action, validation = "") {
    if (running.current) return;
    setError("");
    setNotice("");
    if (validation) {
      setError(validation);
      return;
    }
    running.current = true;
    setBusy(kind);
    try {
      await action();
      if (kind === "password") {
        setCurrent("");
        setNext("");
        setConfirmation("");
        expire();
        navigate("/login", {
          replace: true,
          state: { passwordChanged: true, email: member.email },
        });
        return;
      }
      const updated = await refresh();
      if (!updated) {
        setError(
          "변경 후 회원 정보를 다시 확인하지 못했어요. 다시 로그인해 주세요.",
        );
        return;
      }
      setNickname(updated.nickname ?? "");
      setNotice(
        kind === "nickname"
          ? "닉네임을 변경했어요."
          : kind === "delete"
            ? "프로필 사진을 삭제했어요."
            : "프로필 사진을 저장했어요.",
      );
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
    } catch (failure) {
      setError(profileError(failure));
      if (failure.status === 401) expire();
    } finally {
      running.current = false;
      setBusy("");
      if (kind === "password") {
        setCurrent("");
        setNext("");
        setConfirmation("");
      }
    }
  }
  return (
    <section className={styles.root} aria-labelledby="profile-title">
      <h2 id="profile-title">내 정보 관리</h2>
      <p>닉네임과 프로필 사진, 비밀번호를 관리해요.</p>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          change(
            "nickname",
            () => profileApi.nickname(nickname),
            nicknameError(nickname),
          );
        }}
      >
        <fieldset disabled={!!busy}>
          <legend>닉네임</legend>
          <label htmlFor="profile-nickname">닉네임 (2~30자)</label>
          <input
            id="profile-nickname"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            autoComplete="nickname"
            required
          />
          <button className="button dark" type="submit">
            {busy === "nickname" ? "저장 중…" : "닉네임 저장"}
          </button>
        </fieldset>
      </form>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          change("image", () => profileApi.image(file), imageError(file));
        }}
      >
        <fieldset disabled={!!busy}>
          <legend>프로필 사진</legend>
          {member.profileImageUrl ? (
            <img
              className={styles.avatar}
              src={member.profileImageUrl}
              alt="현재 프로필 사진"
            />
          ) : (
            <p>등록된 프로필 사진이 없어요.</p>
          )}
          <label htmlFor="profile-image">사진 선택</label>
          <input
            ref={fileInput}
            id="profile-image"
            type="file"
            accept="image/jpeg,image/png"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <p>
            JPEG·PNG, 2 MiB 이하, 가로·세로 4096픽셀 이하, 총 1200만 픽셀
            이하예요. 사진은 정사각형으로 저장돼요.
          </p>
          <div className={styles.actions}>
            <button className="button dark" type="submit" disabled={!file}>
              사진 등록·변경
            </button>
            <button
              className="button"
              type="button"
              disabled={!member.profileImageUrl}
              onClick={() => change("delete", () => profileApi.deleteImage())}
            >
              사진 삭제
            </button>
          </div>
        </fieldset>
      </form>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          change(
            "password",
            () => profileApi.password(current, next),
            passwordError(current, next, confirmation),
          );
        }}
      >
        <fieldset disabled={!!busy}>
          <legend>비밀번호 변경</legend>
          <label htmlFor="profile-current">현재 비밀번호</label>
          <input
            id="profile-current"
            type="password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoComplete="current-password"
            required
          />
          <label htmlFor="profile-new">새 비밀번호 (8~128자)</label>
          <input
            id="profile-new"
            type="password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            autoComplete="new-password"
            required
          />
          <label htmlFor="profile-confirm">새 비밀번호 확인</label>
          <input
            id="profile-confirm"
            type="password"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            autoComplete="new-password"
            required
          />
          <p>
            변경하면 로그인 상태가 초기화돼요. 새 비밀번호로 다시 로그인해
            주세요.
          </p>
          <button className="button dark" type="submit">
            {busy === "password" ? "변경 중…" : "비밀번호 변경"}
          </button>
        </fieldset>
      </form>
    </section>
  );
}
