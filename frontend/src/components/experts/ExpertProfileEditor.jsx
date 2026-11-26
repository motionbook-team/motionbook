import { useEffect, useState } from "react";
import { Link } from "react-router";
import { expertProfileApi } from "../../services/expertProfiles.js";
import styles from "../../pages/ExpertsPage.module.css";

const emptyProfile = {
  specialties: [],
  experienceSummary: "",
  bio: "",
  coachingPhilosophy: "",
  credentials: [],
  published: false,
  showProfileImage: false,
};

const textFields = [
  ["experienceSummary", "경력", 1000],
  ["bio", "자기소개", 2000],
  ["coachingPhilosophy", "지도 철학", 2000],
];

function editable(profile = emptyProfile) {
  return { ...profile, specialties: profile.specialties.join(", ") };
}

export default function ExpertProfileEditor() {
  const [account, setAccount] = useState(null);
  const [draft, setDraft] = useState(null);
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
    setDraft((previous) => ({ ...previous, [field]: value }));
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
        specialties: draft.specialties
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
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
    <section className="expert-panel" aria-labelledby="expert-editor-title">
      <h2 id="expert-editor-title">공개 프로필</h2>
      <p>
        공개 이름 {account.displayName || "미등록"} ·{" "}
        <Link to="/account">닉네임과 사진 관리</Link>
      </p>
      <p>
        현재 {account.profile?.published ? "공개" : "비공개"}
        {account.profile?.published && (
          <>
            {" "}
            · <Link to={"/experts/" + account.expertId}>공개 프로필 보기</Link>
          </>
        )}
      </p>
      <form className="commerce-stack" onSubmit={save}>
        <fieldset
          className={"commerce-stack " + styles.editor}
          disabled={saving || !account.canEdit}
        >
          <label>
            전문 분야
            <input
              value={draft.specialties}
              onChange={(event) => change("specialties", event.target.value)}
              placeholder="쉼표로 구분해 최대 10개 입력"
              maxLength={610}
            />
          </label>
          {textFields.map(([key, label, limit]) => (
            <label key={key}>
              {label}
              <textarea
                rows={4}
                value={draft[key]}
                maxLength={limit}
                onChange={(event) => change(key, event.target.value)}
              />
            </label>
          ))}
          <section className="commerce-stack" aria-label="자격증">
            <h3>자격증</h3>
            <p className="fineprint">
              공개 페이지에 본인 기재 정보로 표시됩니다.
            </p>
            {draft.credentials.map((item, index) => (
              <div key={index} className="commerce-form-grid">
                {[
                  ["name", "자격명"],
                  ["issuer", "발급기관"],
                ].map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <input
                      required
                      value={item[key]}
                      maxLength={100}
                      onChange={(event) =>
                        change(
                          "credentials",
                          draft.credentials.map((entry, n) =>
                            n === index
                              ? { ...entry, [key]: event.target.value }
                              : entry,
                          ),
                        )
                      }
                    />
                  </label>
                ))}
                <button
                  className="button"
                  type="button"
                  onClick={() =>
                    change(
                      "credentials",
                      draft.credentials.filter((_, n) => n !== index),
                    )
                  }
                >
                  삭제
                </button>
              </div>
            ))}
            <button
              className="button"
              type="button"
              disabled={draft.credentials.length >= 10}
              onClick={() =>
                change("credentials", [
                  ...draft.credentials,
                  { name: "", issuer: "" },
                ])
              }
            >
              자격증 추가
            </button>
          </section>
          <label>
            <input
              type="checkbox"
              checked={draft.showProfileImage}
              onChange={(event) =>
                change("showProfileImage", event.target.checked)
              }
            />{" "}
            회원 프로필 사진 공개
          </label>
          <label>
            <input
              type="checkbox"
              checked={draft.published}
              disabled={!account.displayName}
              onChange={(event) => change("published", event.target.checked)}
            />{" "}
            전문가 찾기에 내 프로필 공개
          </label>
          {!account.displayName && (
            <p>공개하려면 내 계정에서 닉네임을 먼저 등록해 주세요.</p>
          )}
          <button className="button dark" type="submit">
            {saving ? "저장 중…" : "저장"}
          </button>
        </fieldset>
      </form>
      {!account.canEdit && (
        <p>활성 전문가 자격이 있어야 프로필을 수정할 수 있습니다.</p>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
