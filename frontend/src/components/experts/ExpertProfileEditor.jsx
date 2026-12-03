import { useEffect, useState } from "react";
import { Link } from "react-router";
import ExpertPhoto from "./ExpertPhoto.jsx";
import { expertProfileApi } from "../../services/expertProfiles.js";
import styles from "./ExpertProfileEditor.module.css";

const emptyProfile = {
  specialties: [],
  experienceSummary: "",
  bio: "",
  coachingPhilosophy: "",
  published: false,
};

const textFields = [
  {
    key: "experienceSummary",
    label: "경력",
    limit: 1000,
    rows: 3,
    placeholder: "관련 경력과 활동 이력을 간략하게 작성해 주세요.",
  },
  {
    key: "bio",
    label: "자기소개",
    limit: 2000,
    rows: 4,
    placeholder: "전문가로서의 소개를 작성해 주세요.",
  },
  {
    key: "coachingPhilosophy",
    label: "지도 철학",
    limit: 2000,
    rows: 3,
    placeholder: "지도할 때 중요하게 생각하는 기준이나 철학을 작성해 주세요.",
  },
];

function editable(profile = emptyProfile) {
  const fields = { ...profile };
  delete fields.credentials;
  return {
    ...emptyProfile,
    ...fields,
    specialties: Array.isArray(profile.specialties)
      ? profile.specialties.slice(0, 3)
      : [],
  };
}

export default function ExpertProfileEditor() {
  const [account, setAccount] = useState(null);
  const [draft, setDraft] = useState(null);
  const [specialtyInput, setSpecialtyInput] = useState("");
  const [credentials, setCredentials] = useState([]);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    expertProfileApi
      .own(abort.signal)
      .then((result) => {
        if (abort.signal.aborted) return;
        setAccount(result);
        setDraft(editable(result.profile ?? undefined));
      })
      .catch((failure) => {
        if (!abort.signal.aborted) setError(failure.message);
      });
    return () => abort.abort();
  }, [attempt]);

  function change(field, value) {
    setMessage("");
    setError("");
    setDraft((previous) => ({ ...previous, [field]: value }));
  }

  function addSpecialty() {
    const value = specialtyInput.trim();
    if (!value || !draft || draft.specialties.length >= 3) return;
    if (
      draft.specialties.some(
        (item) =>
          item.toLocaleLowerCase("ko-KR") === value.toLocaleLowerCase("ko-KR"),
      )
    ) {
      setError("이미 추가된 전문 분야입니다.");
      return;
    }
    change("specialties", [...draft.specialties, value]);
    setSpecialtyInput("");
  }

  function updateCredential(index, value) {
    setMessage("");
    setError("");
    setCredentials((current) =>
      current.map((item, position) => (position === index ? value : item)),
    );
  }

  function addCredential() {
    setMessage("");
    setError("");
    setCredentials((current) =>
      current.length >= 10 ? current : [...current, ""],
    );
  }

  function removeCredential(index) {
    setMessage("");
    setError("");
    setCredentials((current) =>
      current.filter((_, position) => position !== index),
    );
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await expertProfileApi.save({
        ...draft,
        specialties: draft.specialties,
      });
      setAccount(result);
      setDraft(editable(result.profile));
      setMessage(
        result.profile.published
          ? "공개 프로필을 저장했습니다."
          : "비공개로 저장했습니다.",
      );
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  if (!account || !draft) {
    return error ? (
      <p role="alert">
        {error}{" "}
        <button
          className="button"
          type="button"
          onClick={() => {
            setError("");
            setAttempt((value) => value + 1);
          }}
        >
          다시 시도
        </button>
      </p>
    ) : (
      <p role="status">프로필을 불러오는 중입니다.</p>
    );
  }

  return (
    <section
      className={styles.editorPage}
      aria-labelledby="expert-editor-title"
    >
      <header className={styles.pageHeading}>
        <div>
          <h2 id="expert-editor-title">전문가 프로필 수정</h2>
          <p>공개될 전문가 정보를 관리합니다.</p>
        </div>
        <span
          className={draft.published ? styles.publicBadge : styles.privateBadge}
        >
          {draft.published ? "공개 중" : "비공개"}
        </span>
      </header>

      <form className={styles.form} onSubmit={save}>
        <fieldset
          className={styles.fields}
          disabled={saving || !account.canEdit}
        >
          <div className={styles.profileHeader}>
            <div className={styles.photo}>
              <ExpertPhoto
                name={account.displayName || "전문가"}
                url={
                  account.hasProfileImage ? "/api/auth/me/profile-image" : null
                }
              />
            </div>
            <div className={styles.identity}>
              <span className={styles.fieldLabel}>공개 이름</span>
              <strong>{account.displayName || "닉네임 미등록"}</strong>
              <Link to="/account">닉네임 및 사진 관리</Link>
            </div>
          </div>

          <section className={styles.section} aria-labelledby="specialty-title">
            <div className={styles.sectionHeading}>
              <div>
                <h3 id="specialty-title">전문 분야</h3>
                <p>가장 자신 있는 분야를 최대 3개까지 등록하세요.</p>
              </div>
              <span className={styles.count}>{draft.specialties.length}/3</span>
            </div>
            <div className={styles.specialtyTags}>
              {draft.specialties.map((specialty) => (
                <span className={styles.specialtyTag} key={specialty}>
                  {specialty}
                  <button
                    type="button"
                    aria-label={specialty + " 삭제"}
                    onClick={() =>
                      change(
                        "specialties",
                        draft.specialties.filter((item) => item !== specialty),
                      )
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
              {draft.specialties.length === 0 && (
                <span className={styles.emptyText}>
                  등록된 전문 분야가 없습니다.
                </span>
              )}
            </div>
            <div className={styles.addRow}>
              <input
                value={specialtyInput}
                onChange={(event) => setSpecialtyInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addSpecialty();
                  }
                }}
                maxLength={60}
                placeholder="전문 분야 입력"
                aria-label="추가할 전문 분야"
              />
              <button
                className={styles.outlineButton}
                type="button"
                onClick={addSpecialty}
                disabled={
                  !specialtyInput.trim() || draft.specialties.length >= 3
                }
              >
                + 추가
              </button>
            </div>
          </section>

          <section className={styles.section} aria-label="전문가 소개">
            <div className={styles.sectionHeading}>
              <h3>전문가 소개</h3>
            </div>
            <div className={styles.textFields}>
              {textFields.map(({ key, label, limit, rows, placeholder }) => (
                <label className={styles.textField} key={key}>
                  <span className={styles.fieldLabel}>{label}</span>
                  <textarea
                    rows={rows}
                    value={draft[key]}
                    maxLength={limit}
                    placeholder={placeholder}
                    onChange={(event) => change(key, event.target.value)}
                  />
                  <span className={styles.counter}>
                    {draft[key].length}/{limit}
                  </span>
                </label>
              ))}
            </div>
          </section>

          <section
            className={styles.section}
            aria-labelledby="credential-title"
          >
            <div className={styles.sectionHeading}>
              <div>
                <h3 id="credential-title">자격증</h3>
                <p>프로필에 표시할 자격증 이름을 입력하세요.</p>
              </div>
              <span className={styles.count}>{credentials.length}/10</span>
            </div>
            <div className={styles.credentialList}>
              {credentials.map((credential, index) => (
                <div className={styles.credentialRow} key={index}>
                  <input
                    value={credential}
                    maxLength={100}
                    aria-label={index + 1 + "번째 자격증"}
                    placeholder="자격증 이름"
                    onChange={(event) =>
                      updateCredential(index, event.target.value)
                    }
                  />
                  <button
                    className={styles.removeButton}
                    type="button"
                    aria-label={index + 1 + "번째 자격증 삭제"}
                    onClick={() => removeCredential(index)}
                  >
                    ×
                  </button>
                </div>
              ))}
              {credentials.length === 0 && (
                <span className={styles.emptyText}>
                  등록된 자격증이 없습니다.
                </span>
              )}
            </div>
            <button
              className={[
                styles.outlineButton,
                styles.credentialAddButton,
              ].join(" ")}
              type="button"
              disabled={credentials.length >= 10}
              onClick={addCredential}
            >
              + 자격증 추가
            </button>
            <p className={styles.helper}>
              발표용 목록이며 서버에 저장되지 않습니다.
            </p>
          </section>
          <section className={styles.visibility} aria-label="공개 설정">
            <div className={styles.visibilityCopy}>
              <h3>공개 설정</h3>
              <p>전문가 찾기에 내 프로필을 표시합니다.</p>
            </div>
            <label className={styles.switchRow}>
              <span className={styles.switchControl}>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label="전문가 찾기에 내 프로필 공개"
                  checked={draft.published}
                  disabled={!account.displayName}
                  onChange={(event) =>
                    change("published", event.target.checked)
                  }
                />
                <span className={styles.switchTrack}>
                  <span />
                </span>
              </span>
            </label>
          </section>

          {!account.displayName && (
            <p className={styles.helper}>
              프로필을 공개하려면 내 계정에서 닉네임을 먼저 등록해 주세요.
            </p>
          )}

          <button className={styles.saveButton} type="submit">
            {saving ? "저장 중…" : "변경사항 저장"}
          </button>
        </fieldset>
      </form>

      {!account.canEdit && (
        <p className={styles.feedback}>
          활성 전문가 자격이 있어야 프로필을 수정할 수 있습니다.
        </p>
      )}
      {message && (
        <p className={styles.successMessage} role="status">
          {message}
        </p>
      )}
      {error && (
        <p className={styles.errorMessage} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
