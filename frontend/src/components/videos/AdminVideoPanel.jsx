import { useEffect, useState } from "react";
import "./AdminVideoPanel.css";
import { useAuth } from "../../context/authContext.js";
import {
  referenceApi,
  referenceExerciseApi,
} from "../../services/references.js";

const STATUS_LABELS = {
  PENDING: "분류 대기",
  CLASSIFIED: "분류 완료",
};

const SUGGESTION_SOURCES = {
  CLASSIFIED: "현재 DB에 저장된 관리자 분류",
  GEMINI: "Gemini 영상 분석 제안",
  PREVIOUS_CLASSIFICATION: "동일한 입력명으로 분류된 기존 사례",
  KNOWN_NAME: "등록된 운동명·동의어",
  EXPERT_INPUT: "전문가가 입력한 운동명",
};

const AI_STATUS_LABELS = {
  NOT_STARTED: "요청 전",
  PROCESSING: "분석 중",
  COMPLETED: "제안 준비 완료",
  FAILED: "분석 실패",
};

const VECTOR_STATUS_LABELS = {
  NOT_STARTED: "검색 자료 없음",
  PROCESSING: "영상 특징 저장 중",
  READY: "검색 준비 완료",
  FAILED: "영상 특징 저장 실패",
};

function initialDraft(row) {
  const suggestion = row?.suggestion;
  return {
    familyCode: suggestion?.familyCode || "",
    newFamilyName: suggestion?.newFamilyName || "",
    displayName:
      suggestion?.displayName || row?.classification?.rawExerciseName || "",
  };
}

function videoStatus(video) {
  if (video.processingStatus === "READY") return "YOLO 검토 통과";
  if (video.processingStatus === "FAILED") return "YOLO 검토 실패";
  return "YOLO 검토 중";
}

export default function AdminVideoPanel() {
  const { member, loading: authLoading } = useAuth();
  const [rows, setRows] = useState([]);
  const [families, setFamilies] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(initialDraft(null));
  const [filter, setFilter] = useState("PENDING");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState("");
  const [similarityState, setSimilarityState] = useState({
    referenceId: null,
    data: null,
    error: "",
  });

  const selected = rows.find((row) => row.video.referenceId === selectedId);
  const similarity =
    similarityState.referenceId === selectedId ? similarityState.data : null;
  const similarityError =
    similarityState.referenceId === selectedId ? similarityState.error : "";
  const selectedAiStatus = selected?.classification.aiStatus;
  const visibleRows = rows.filter(
    (row) =>
      filter === "ALL" || row.classification.classificationStatus === filter,
  );

  async function refresh(preferId = selectedId) {
    const [videos, known] = await Promise.all([
      referenceApi.adminClassificationList(),
      referenceExerciseApi.list(),
    ]);
    setRows(videos);
    setFamilies(known);
    setLoadError("");

    const current =
      videos.find((row) => row.video.referenceId === preferId) || videos[0];
    setSelectedId(current?.video.referenceId || null);
    setDraft(initialDraft(current));
  }

  useEffect(() => {
    if (authLoading || member?.role !== "ADMIN") return undefined;

    let active = true;
    Promise.all([
      referenceApi.adminClassificationList(),
      referenceExerciseApi.list(),
    ])
      .then(([videos, known]) => {
        if (!active) return;
        setRows(videos);
        setFamilies(known);
        setSelectedId(videos[0]?.video.referenceId || null);
        setDraft(initialDraft(videos[0]));
      })
      .catch((error) => {
        if (active) {
          setLoadError(error.message || "분류 목록을 불러오지 못했습니다.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [member?.role, authLoading]);

  useEffect(() => {
    if (!selectedId || member?.role !== "ADMIN") return undefined;

    let active = true;
    const load = () =>
      referenceApi
        .adminSimilar(selectedId)
        .then((result) => {
          if (active)
            setSimilarityState({
              referenceId: selectedId,
              data: result,
              error: "",
            });
        })
        .catch((error) => {
          if (active)
            setSimilarityState({
              referenceId: selectedId,
              data: null,
              error: error.message,
            });
        });

    load();
    const timer = window.setInterval(load, 7000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [selectedId, member?.role]);

  useEffect(() => {
    if (!selectedId || selectedAiStatus !== "PROCESSING") return undefined;

    let active = true;
    const timer = window.setInterval(() => {
      referenceApi
        .adminClassificationList()
        .then((videos) => {
          if (active) setRows(videos);
        })
        .catch(() => {});
    }, 4000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [selectedId, selectedAiStatus]);

  if (authLoading) {
    return <section className="expert-panel">관리자 계정 확인 중…</section>;
  }

  if (member?.role !== "ADMIN") {
    return (
      <section className="expert-panel admin-review-panel">
        <h2>운동 분류 관리</h2>
        <p>관리자 계정으로 로그인해야 DB 운동 분류를 수정할 수 있습니다.</p>
      </section>
    );
  }

  function pick(row) {
    setSelectedId(row.video.referenceId);
    setDraft(initialDraft(row));
    setNotice("");
  }

  async function saveClassification() {
    if (!selected || busy) return;
    if (
      !selected.video.processingStatus ||
      selected.video.processingStatus !== "READY"
    ) {
      setNotice("YOLO 검토가 통과된 영상만 분류할 수 있습니다.");
      return;
    }
    if (!draft.familyCode) {
      setNotice("DB에 저장할 운동군을 선택해 주세요.");
      return;
    }
    if (draft.familyCode === "NEW" && !draft.newFamilyName.trim()) {
      setNotice("새 운동군 이름을 입력해 주세요.");
      return;
    }
    if (!draft.displayName.trim()) {
      setNotice("DB에 저장할 운동명을 입력해 주세요.");
      return;
    }

    setBusy(true);
    setNotice("");
    try {
      await referenceApi.adminClassify(selectedId, {
        familyCode: draft.familyCode === "NEW" ? null : draft.familyCode,
        newFamilyName:
          draft.familyCode === "NEW" ? draft.newFamilyName.trim() : null,
        displayName: draft.displayName.trim(),
        expectedVersion: selected.classification.version,
      });
      await refresh(selectedId);
      setFilter("ALL");
      setNotice(
        "DB 운동 분류를 저장했습니다. 영상의 YOLO 상태는 변경하지 않았습니다.",
      );
    } catch (error) {
      setNotice("분류 저장 실패: " + error.message);
    } finally {
      setBusy(false);
    }
  }

  async function requestSuggestion() {
    if (!selected || busy) return;
    if (selected.video.processingStatus !== "READY") {
      setNotice("YOLO 검토가 통과된 영상만 분류 제안을 요청할 수 있습니다.");
      return;
    }

    setBusy(true);
    setNotice("");
    try {
      await referenceApi.adminRequestSuggestion(selectedId);
      await refresh(selectedId);
      setNotice(
        "Gemini 분류 제안을 요청했습니다. 제안은 DB에 자동 저장되지 않습니다.",
      );
    } catch (error) {
      setNotice("분류 제안 요청 실패: " + error.message);
    } finally {
      setBusy(false);
    }
  }

  async function buildVector() {
    if (!selected || busy) return;
    setBusy(true);
    setNotice("");
    try {
      await referenceApi.adminIndex(selectedId);
      setSimilarityState({ referenceId: selectedId, data: null, error: "" });
      setNotice("유사 영상 검색 자료 생성을 요청했습니다.");
    } catch (error) {
      setNotice("검색 자료 생성 실패: " + error.message);
    } finally {
      setBusy(false);
    }
  }

  function applySuggestion() {
    if (!selected) return;
    setDraft(initialDraft(selected));
    setNotice("추천값을 입력란에 가져왔습니다. 저장 전 내용을 확인해 주세요.");
  }

  async function reload() {
    setLoading(true);
    try {
      await refresh(selectedId);
    } catch (error) {
      setLoadError(error.message || "분류 목록을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="expert-panel admin-review-panel">
      <h2>운동 분류 관리</h2>
      <p>
        YOLO가 영상의 동작을 검토하고 공개 가능 여부를 결정합니다. 관리자는 이
        화면에서 DB에 저장할 운동군과 운동명만 지정합니다. Gemini와 유사 영상
        검색은 참고 자료이며 최종 분류를 자동 저장하지 않습니다.
      </p>

      {loading ? (
        <p>분류 목록 조회 중…</p>
      ) : loadError ? (
        <div className="admin-classification-error" role="alert">
          <strong>분류 목록을 불러오지 못했습니다.</strong>
          <p>{loadError}</p>
          <button type="button" onClick={reload}>
            다시 불러오기
          </button>
        </div>
      ) : (
        <>
          <div className="admin-classification-summary">
            <span>
              분류 대기{" "}
              <strong>
                {
                  rows.filter(
                    (row) =>
                      row.classification.classificationStatus === "PENDING",
                  ).length
                }
                건
              </strong>
            </span>
            <span>
              분류 완료{" "}
              <strong>
                {
                  rows.filter(
                    (row) =>
                      row.classification.classificationStatus === "CLASSIFIED",
                  ).length
                }
                건
              </strong>
            </span>
            <span>전체 {rows.length}건</span>
          </div>

          {notice && (
            <p className="admin-classification-notice" role="status">
              {notice}
            </p>
          )}

          <div className="admin-classification-layout">
            <aside className="admin-classification-list">
              <label>
                분류 상태
                <select
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                >
                  <option value="PENDING">분류 대기</option>
                  <option value="CLASSIFIED">분류 완료</option>
                  <option value="ALL">전체</option>
                </select>
              </label>

              {visibleRows.length === 0 && <p>해당 상태의 영상이 없습니다.</p>}

              {visibleRows.map((row) => (
                <button
                  key={row.video.referenceId}
                  type="button"
                  className="admin-classification-row"
                  aria-pressed={selectedId === row.video.referenceId}
                  onClick={() => pick(row)}
                >
                  <strong>{row.video.title}</strong>
                  <span>{row.classification.rawExerciseName}</span>
                  <small>
                    {videoStatus(row.video)} ·{" "}
                    {STATUS_LABELS[row.classification.classificationStatus]}
                  </small>
                </button>
              ))}
            </aside>

            <div className="admin-classification-detail">
              {!selected ? (
                <p>분류할 영상을 선택해 주세요.</p>
              ) : (
                <>
                  <h3>{selected.video.title}</h3>
                  <video
                    key={selectedId}
                    controls
                    preload="metadata"
                    playsInline
                    src={referenceApi.adminClassificationVideoUrl(selectedId)}
                  />

                  <div className="admin-classification-status">
                    <span>
                      영상 상태: <strong>{videoStatus(selected.video)}</strong>
                    </span>
                    <span>
                      DB 분류:{" "}
                      <strong>
                        {
                          STATUS_LABELS[
                            selected.classification.classificationStatus
                          ]
                        }
                      </strong>
                    </span>
                    {selected.video.poseError && (
                      <small>{selected.video.poseError}</small>
                    )}
                  </div>

                  <section className="admin-classification-box">
                    <h4>AI 분류 제안</h4>
                    <p>
                      상태:{" "}
                      {AI_STATUS_LABELS[selected.classification.aiStatus] ||
                        "확인 불가"}
                    </p>
                    <p>
                      추천 근거:{" "}
                      {SUGGESTION_SOURCES[selected.suggestion.source] || "없음"}
                    </p>
                    {selected.classification.aiStatus === "COMPLETED" && (
                      <>
                        <p>
                          추천 운동군:{" "}
                          {selected.suggestion.familyCode === "NEW"
                            ? selected.suggestion.newFamilyName
                            : families.find(
                                (item) =>
                                  item.exerciseId ===
                                  selected.suggestion.familyCode,
                              )?.name ||
                              selected.suggestion.familyCode ||
                              "미분류"}
                        </p>
                        <p>추천 운동명: {selected.suggestion.displayName}</p>
                        {selected.suggestion.equipment && (
                          <p>기구: {selected.suggestion.equipment}</p>
                        )}
                        {selected.suggestion.confidence != null && (
                          <small>
                            모델 자체 평가{" "}
                            {(selected.suggestion.confidence * 100).toFixed(0)}%
                            · 검증된 확률은 아닙니다.
                          </small>
                        )}
                        {selected.suggestion.visualEvidence && (
                          <small>
                            영상 근거: {selected.suggestion.visualEvidence}
                          </small>
                        )}
                        {selected.suggestion.movementSummary && (
                          <small>
                            동작 특징: {selected.suggestion.movementSummary}
                          </small>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={applySuggestion}
                        >
                          추천값 가져오기
                        </button>
                      </>
                    )}
                    {selected.classification.aiError && (
                      <p role="alert">{selected.classification.aiError}</p>
                    )}
                    <button
                      type="button"
                      disabled={
                        busy ||
                        selected.video.processingStatus !== "READY" ||
                        selected.classification.aiStatus === "PROCESSING"
                      }
                      onClick={requestSuggestion}
                    >
                      {selected.classification.aiStatus === "FAILED"
                        ? "Gemini 제안 다시 요청"
                        : "Gemini 분류 제안 요청"}
                    </button>
                  </section>

                  <section className="admin-classification-box">
                    <h4>유사 운동 영상</h4>
                    <p>
                      {VECTOR_STATUS_LABELS[similarity?.status] ||
                        "검색 자료 확인 중"}
                      {similarity?.sourceKind === "TEXT"
                        ? " · 영상 대신 동작 설명 사용"
                        : ""}
                    </p>
                    {similarityError && <p role="alert">{similarityError}</p>}
                    {similarity?.error && (
                      <p role="alert">{similarity.error}</p>
                    )}
                    {similarity?.matches?.map((match) => (
                      <div
                        className="admin-classification-match"
                        key={match.referenceId}
                      >
                        <strong>{match.exerciseName}</strong>
                        <span>{match.title}</span>
                        <small>
                          동작 유사도 {(match.similarity * 100).toFixed(1)}% ·
                          정확도 확률이 아닙니다.
                        </small>
                      </div>
                    ))}
                    {similarity?.status !== "READY" &&
                      similarity?.status !== "PROCESSING" && (
                        <button
                          type="button"
                          disabled={
                            busy || selected.video.processingStatus !== "READY"
                          }
                          onClick={buildVector}
                        >
                          영상 특징 검색 자료 생성
                        </button>
                      )}
                  </section>

                  <section className="admin-classification-form">
                    <h4>DB에 저장할 분류</h4>
                    <label>
                      운동군
                      <select
                        value={draft.familyCode}
                        disabled={
                          busy || selected.video.processingStatus !== "READY"
                        }
                        onChange={(event) =>
                          setDraft((old) => ({
                            ...old,
                            familyCode: event.target.value,
                          }))
                        }
                      >
                        <option value="">선택해 주세요</option>
                        {families.map((family) => (
                          <option
                            key={family.exerciseId}
                            value={family.exerciseId}
                          >
                            {family.name}
                          </option>
                        ))}
                        <option value="NEW">새 운동군 등록</option>
                      </select>
                    </label>

                    {draft.familyCode === "NEW" && (
                      <label>
                        새 운동군 이름
                        <input
                          maxLength={80}
                          value={draft.newFamilyName}
                          disabled={
                            busy || selected.video.processingStatus !== "READY"
                          }
                          onChange={(event) =>
                            setDraft((old) => ({
                              ...old,
                              newFamilyName: event.target.value,
                            }))
                          }
                        />
                      </label>
                    )}

                    <label>
                      운동명
                      <input
                        maxLength={80}
                        value={draft.displayName}
                        disabled={
                          busy || selected.video.processingStatus !== "READY"
                        }
                        onChange={(event) =>
                          setDraft((old) => ({
                            ...old,
                            displayName: event.target.value,
                          }))
                        }
                      />
                    </label>

                    <button
                      type="button"
                      className="admin-classification-save"
                      disabled={
                        busy || selected.video.processingStatus !== "READY"
                      }
                      onClick={saveClassification}
                    >
                      {selected.classification.classificationStatus ===
                      "CLASSIFIED"
                        ? "분류 수정 저장"
                        : "DB 분류 저장"}
                    </button>
                    {selected.video.processingStatus !== "READY" && (
                      <small>
                        YOLO 검토가 통과되면 분류할 수 있습니다. 이 화면에서는
                        영상의 검토 결과를 변경하지 않습니다.
                      </small>
                    )}
                  </section>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
