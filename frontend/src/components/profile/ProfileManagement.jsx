import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "../../context/authContext.js";
import {
  profileApi,
  nicknameError,
  imageError,
  prepareProfileImage,
  passwordError,
  profileError,
} from "../../services/profile.js";
import styles from "./ProfileManagement.module.css";

export default function ProfileManagement({ member, memberType }) {
  const { refresh, expire, logout, error: sessionError } = useAuth();
  const navigate = useNavigate();
  const [nickname, setNickname] = useState(member.nickname ?? "");
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingNickname, setEditingNickname] = useState(false);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const running = useRef(false);
  const fileInput = useRef(null);
  const photoDialog = useRef(null);
  const previewUrlRef = useRef("");
  const displayName = member.nickname?.trim() || "닉네임 미등록";

  useEffect(() => {
    const dialog = photoDialog.current;
    if (!dialog) return;
    if (editingPhoto && !dialog.open) dialog.showModal();
    if (!editingPhoto && dialog.open) dialog.close();
  }, [editingPhoto]);

  function clearPhotoSelection() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = "";
    }
    setPreviewUrl("");
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  function selectPhoto(event) {
    const selected = event.target.files?.[0] ?? null;
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = selected ? URL.createObjectURL(selected) : "";
    setPreviewUrl(previewUrlRef.current);
    setFile(selected);
  }

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  function closePhotoDialog() {
    setEditingPhoto(false);
    clearPhotoSelection();
  }

  async function change(kind, action, validation = "") {
    if (running.current) return;
    setError("");
    setNotice("");
    if (validation) return setError(validation);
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
          "변경 후 회원 정보를 다시 확인하지 못했습니다. 다시 로그인해 주세요.",
        );
        return;
      }
      setNickname(updated.nickname ?? "");
      setNotice(
        kind === "nickname"
          ? "닉네임을 변경했습니다."
          : kind === "delete"
            ? "프로필 사진을 삭제했습니다."
            : "프로필 사진을 저장했습니다.",
      );
      if (kind === "nickname") setEditingNickname(false);
      else setEditingPhoto(false);
      clearPhotoSelection();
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

  async function signOut() {
    if (running.current) return;
    running.current = true;
    setBusy("logout");
    setError("");
    setNotice("");
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (failure) {
      setError(
        failure.message || "로그아웃하지 못했습니다. 다시 시도해 주세요.",
      );
    } finally {
      running.current = false;
      setBusy("");
    }
  }

  function toggleEditor(editor) {
    setError("");
    setNotice("");
    setEditingNickname(editor === "nickname" ? !editingNickname : false);
    setEditingPhoto(editor === "photo" ? !editingPhoto : false);
    setPasswordOpen(editor === "password" ? !passwordOpen : false);
    if (editor !== "photo" || editingPhoto) clearPhotoSelection();
  }

  return (
    <section className={styles.card} aria-label="회원 정보">
      <div className={styles.mainRow}>
        <div className={styles.profileIdentity}>
          <button
            className={styles.avatarButton}
            type="button"
            aria-label="프로필 사진 편집"
            aria-expanded={editingPhoto}
            onClick={() => toggleEditor("photo")}
            disabled={!!busy}
          >
            <img
              src={member.profileImageUrl || "/default-avatar.svg"}
              alt=""
              onError={(event) => {
                event.currentTarget.onerror = null;
                event.currentTarget.src = "/default-avatar.svg";
              }}
            />
            <span className={styles.avatarEdit} aria-hidden="true">
              편집
            </span>
          </button>
          <div className={styles.identityCopy}>
            <div className={styles.nicknameLine}>
              <strong>{displayName}</strong>
              <button
                className={styles.textAction}
                type="button"
                aria-expanded={editingNickname}
                onClick={() => toggleEditor("nickname")}
                disabled={!!busy}
              >
                {editingNickname ? "취소" : "닉네임 수정"}
              </button>
            </div>
            <div className={styles.memberMeta}>
              <span className={styles.role}>{memberType}</span>
              <span className={styles.email}>{member.email}</span>
            </div>
          </div>
        </div>
        <div className={styles.accountActions}>
          <button
            className={styles.actionButton}
            type="button"
            aria-expanded={passwordOpen}
            onClick={() => toggleEditor("password")}
            disabled={!!busy}
          >
            비밀번호 변경{" "}
            <span aria-hidden="true">{passwordOpen ? "−" : "+"}</span>
          </button>
          <button
            className={styles.logoutButton}
            type="button"
            onClick={signOut}
            disabled={!!busy}
          >
            {busy === "logout" ? "로그아웃 중…" : "로그아웃"}
          </button>
        </div>
      </div>

      {editingNickname && (
        <form
          className={styles.editor}
          onSubmit={(event) => {
            event.preventDefault();
            change(
              "nickname",
              () => profileApi.nickname(nickname),
              nicknameError(nickname),
            );
          }}
        >
          <label htmlFor="profile-nickname">닉네임</label>
          <input
            id="profile-nickname"
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
            placeholder="사용할 닉네임"
            autoComplete="nickname"
            minLength={2}
            maxLength={30}
            required
            disabled={!!busy}
          />
          <button type="submit" disabled={!!busy}>
            {busy === "nickname" ? "저장 중…" : "저장"}
          </button>
        </form>
      )}

      <dialog
        ref={photoDialog}
        className={styles.photoDialog}
        aria-labelledby="profile-photo-title"
        aria-describedby="profile-photo-description"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onClose={closePhotoDialog}
        onClick={(event) => {
          if (event.target === event.currentTarget && !busy) {
            event.currentTarget.close();
          }
        }}
      >
        <form
          className={styles.photoModal}
          onSubmit={(event) => {
            event.preventDefault();
            change(
              "image",
              async () => profileApi.image(await prepareProfileImage(file)),
              imageError(file),
            );
          }}
        >
          <div className={styles.photoModalHeader}>
            <div>
              <h2 id="profile-photo-title">프로필 사진 변경</h2>
              <p id="profile-photo-description">
                나를 나타내는 사진을 선택해 주세요.
              </p>
            </div>
            <button
              className={styles.modalClose}
              type="button"
              aria-label="닫기"
              disabled={!!busy}
              onClick={() => photoDialog.current?.close()}
            >
              ×
            </button>
          </div>

          <div className={styles.photoPreview}>
            <img
              src={
                previewUrl || member.profileImageUrl || "/default-avatar.svg"
              }
              alt="프로필 사진 미리보기"
              onError={(event) => {
                event.currentTarget.onerror = null;
                event.currentTarget.src = "/default-avatar.svg";
              }}
            />
          </div>

          <div className={styles.photoPicker}>
            <input
              ref={fileInput}
              className={styles.fileInput}
              id="profile-image"
              type="file"
              accept="image/*"
              onChange={selectPhoto}
              disabled={!!busy}
            />
            <label className={styles.fileLabel} htmlFor="profile-image">
              사진 선택
            </label>
            <span className={styles.fileName} aria-live="polite">
              {file?.name || "선택된 사진이 없습니다."}
            </span>
          </div>
          <p className={styles.photoHint}>
            브라우저에서 열 수 있는 이미지 형식 · 원본 20MB 이하 · 저장 시 자동
            변환 및 압축
          </p>

          {error && (
            <p className={styles.modalError} role="alert">
              {error}
            </p>
          )}

          <div className={styles.photoModalActions}>
            {member.profileImageUrl && (
              <button
                className={styles.photoDeleteButton}
                type="button"
                disabled={!!busy}
                onClick={() => change("delete", () => profileApi.deleteImage())}
              >
                {busy === "delete" ? "삭제 중…" : "사진 삭제"}
              </button>
            )}
            <div className={styles.photoModalRight}>
              <button
                className={styles.photoCancelButton}
                type="button"
                disabled={!!busy}
                onClick={() => photoDialog.current?.close()}
              >
                취소
              </button>
              <button
                className={styles.photoSaveButton}
                type="submit"
                disabled={!file || !!busy}
              >
                {busy === "image" ? "변환·저장 중…" : "사진 저장"}
              </button>
            </div>
          </div>
        </form>
      </dialog>

      {passwordOpen && (
        <form
          className={styles.passwordEditor}
          onSubmit={(event) => {
            event.preventDefault();
            change(
              "password",
              () => profileApi.password(current, next),
              passwordError(current, next, confirmation),
            );
          }}
        >
          <label>
            현재 비밀번호
            <input
              type="password"
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
              autoComplete="current-password"
              required
              disabled={!!busy}
            />
          </label>
          <label>
            새 비밀번호
            <input
              type="password"
              value={next}
              onChange={(event) => setNext(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
              disabled={!!busy}
            />
          </label>
          <label>
            새 비밀번호 확인
            <input
              type="password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="new-password"
              required
              disabled={!!busy}
            />
          </label>
          <div className={styles.passwordFooter}>
            <span>변경 후 다시 로그인해야 합니다.</span>
            <button type="submit" disabled={!!busy}>
              {busy === "password" ? "변경 중…" : "변경"}
            </button>
          </div>
        </form>
      )}

      {((error && !editingPhoto) || sessionError || notice) && (
        <p
          role={(error && !editingPhoto) || sessionError ? "alert" : "status"}
          className={
            (error && !editingPhoto) || sessionError
              ? styles.error
              : styles.notice
          }
        >
          {(error && !editingPhoto) || sessionError || notice}
        </p>
      )}
    </section>
  );
}
