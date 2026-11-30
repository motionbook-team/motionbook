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
  const [searchQuery, setSearchQuery] = useState("");
  const [familyFilter, setFamilyFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [similarityOpen, setSimilarityOpen] = useState(false);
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
  function matchesListFilters(
    row,
    queryValue = searchQuery,
    nextFamilyFilter = familyFilter,
    nextStatusFilter = filter,
  ) {
    const query = queryValue.trim().toLocaleLowerCase();
    const searchable = [
      row.video.title,
      row.classification.rawExerciseName,
      row.classification.displayName,
      row.suggestion.displayName,
    ]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase();
    const rowFamily =
      row.classification.familyCode || row.suggestion.familyCode || "";
    return (
      (nextStatusFilter === "ALL" ||
        row.classification.classificationStatus === nextStatusFilter) &&
      (!query || searchable.includes(query)) &&
      (nextFamilyFilter === "ALL" ||
        (nextFamilyFilter === "UNASSIGNED"
          ? !rowFamily
          : rowFamily === nextFamilyFilter))
    );
  }
  const filteredRows = rows.filter((row) => matchesListFilters(row));
  const pageSize = 8;
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const pageRows = filteredRows.slice((page - 1) * pageSize, page * pageSize);
  const selectedIndex = filteredRows.findIndex(
    (row) => row.video.referenceId === selectedId,
  );

  async function refresh(preferId = selectedId, preferredFilter = filter) {
    const [videos, known] = await Promise.all([
      referenceApi.adminClassificationList(),
      referenceExerciseApi.list(),
    ]);
    setRows(videos);
    setFamilies(known);
    setLoadError("");

    const candidates = videos.filter(
      (row) =>
        preferredFilter === "ALL" ||
        row.classification.classificationStatus === preferredFilter,
    );
    const current =
      candidates.find((row) => row.video.referenceId === preferId) ||
      candidates[0] ||
      null;
    setSelectedId(current?.video.referenceId || null);
    setDraft(initialDraft(current));
    setPage(1);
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
        const first =
          videos.find(
            (row) => row.classification.classificationStatus === "PENDING",
          ) || videos[0];
        setSelectedId(first?.video.referenceId || null);
        setDraft(initialDraft(first));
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
    if (!selectedId || member?.role !== "ADMIN" || !similarityOpen)
      return undefined;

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
  }, [selectedId, member?.role, similarityOpen]);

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
    setSelectedId(row?.video.referenceId || null);
    setDraft(initialDraft(row));
    setSimilarityOpen(false);
    setNotice("");
  }

  function changeFilter(nextFilter) {
    setFilter(nextFilter);
    setSearchQuery("");
    setFamilyFilter("ALL");
    setPage(1);
    const next = rows.find((row) =>
      matchesListFilters(row, "", "ALL", nextFilter),
    );
    pick(next || null);
  }

  function changeSearch(nextQuery) {
    setSearchQuery(nextQuery);
    setPage(1);
    const candidates = rows.filter((row) => matchesListFilters(row, nextQuery));
    if (!candidates.some((row) => row.video.referenceId === selectedId)) {
      pick(candidates[0] || null);
    }
  }

  function changeFamilyFilter(nextFamily) {
    setFamilyFilter(nextFamily);
    setPage(1);
    const candidates = rows.filter((row) =>
      matchesListFilters(row, searchQuery, nextFamily),
    );
    if (!candidates.some((row) => row.video.referenceId === selectedId)) {
      pick(candidates[0] || null);
    }
  }

  function moveSelection(offset) {
    const nextIndex = selectedIndex + offset;
    if (nextIndex < 0 || nextIndex >= filteredRows.length) return;
    const next = filteredRows[nextIndex];
    setPage(Math.floor(nextIndex / pageSize) + 1);
    pick(next);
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
      const wasPending =
        selected.classification.classificationStatus === "PENDING";
      const pendingBeforeSave = rows.filter(
        (row) => row.classification.classificationStatus === "PENDING",
      );
      const currentQueueIndex = pendingBeforeSave.findIndex(
        (row) => row.video.referenceId === selectedId,
      );
      const nextPendingId =
        pendingBeforeSave[currentQueueIndex + 1]?.video.referenceId || null;
      await referenceApi.adminClassify(selectedId, {
        familyCode: draft.familyCode === "NEW" ? null : draft.familyCode,
        newFamilyName:
          draft.familyCode === "NEW" ? draft.newFamilyName.trim() : null,
        displayName: draft.displayName.trim(),
        expectedVersion: selected.classification.version,
      });
      if (wasPending) {
        await refresh(nextPendingId, "PENDING");
        setFilter("PENDING");
        setSearchQuery("");
        setFamilyFilter("ALL");
        setNotice("분류를 저장했습니다. 다음 대기 영상으로 이동했습니다.");
      } else {
        await refresh(selectedId, filter);
        setNotice("분류 변경 내용을 저장했습니다.");
      }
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
      await refresh(selectedId, filter);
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
      await refresh(selectedId, filter);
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
          <div className="admin-classification-summary" aria-label="분류 현황">
            <span>
              대기{" "}
              <strong>
                {
                  rows.filter(
                    (row) =>
                      row.classification.classificationStatus === "PENDING",
                  ).length
                }
              </strong>
            </span>
            <span>
              완료{" "}
              <strong>
                {
                  rows.filter(
                    (row) =>
                      row.classification.classificationStatus === "CLASSIFIED",
                  ).length
                }
              </strong>
            </span>
            <span>
              전체 <strong>{rows.length}</strong>
            </span>
          </div>

          <div
            className="admin-classification-tabs"
            role="tablist"
            aria-label="분류 상태"
          >
            {[
              { value: "PENDING", label: "분류 대기" },
              { value: "CLASSIFIED", label: "분류 완료" },
              { value: "ALL", label: "전체 영상" },
            ].map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={filter === tab.value}
                className={filter === tab.value ? "is-active" : ""}
                onClick={() => changeFilter(tab.value)}
              >
                {tab.label}
                <span>
                  {tab.value === "ALL"
                    ? rows.length
                    : rows.filter(
                        (row) =>
                          row.classification.classificationStatus === tab.value,
                      ).length}
                </span>
              </button>
            ))}
          </div>

          {notice && (
            <p className="admin-classification-notice" role="status">
              {notice}
            </p>
          )}

          <div className="admin-classification-layout">
            <aside className="admin-classification-list">
              <div className="admin-classification-list-heading">
                <div>
                  <strong>영상 목록</strong>
                  <span>{filteredRows.length}개</span>
                </div>
                <button
                  type="button"
                  className="admin-classification-refresh"
                  onClick={reload}
                  disabled={loading}
                >
                  새로고침
                </button>
              </div>
              <label className="admin-classification-search">
                <span className="sr-only">영상 검색</span>
                <input
                  type="search"
                  value={searchQuery}
                  placeholder="영상명 또는 운동명 검색"
                  onChange={(event) => changeSearch(event.target.value)}
                />
              </label>
              <label className="admin-classification-family-filter">
                <span>운동군</span>
                <select
                  value={familyFilter}
                  onChange={(event) => changeFamilyFilter(event.target.value)}
                >
                  <option value="ALL">전체 운동군</option>
                  <option value="UNASSIGNED">미분류</option>
                  {families.map((family) => (
                    <option key={family.exerciseId} value={family.exerciseId}>
                      {family.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="admin-classification-rows" aria-live="polite">
                {pageRows.length === 0 ? (
                  <p className="admin-classification-empty">
                    검색 조건에 맞는 영상이 없습니다.
                  </p>
                ) : (
                  pageRows.map((row) => (
                    <button
                      key={row.video.referenceId}
                      type="button"
                      className="admin-classification-row"
                      aria-pressed={selectedId === row.video.referenceId}
                      onClick={() => pick(row)}
                    >
                      <span className="admin-classification-row-title">
                        {row.video.title}
                      </span>
                      <span className="admin-classification-row-meta">
                        {row.classification.rawExerciseName || "운동명 미등록"}
                      </span>
                      <span className="admin-classification-row-foot">
                        <small>{videoStatus(row.video)}</small>
                        <small
                          className={
                            row.classification.classificationStatus ===
                            "CLASSIFIED"
                              ? "is-classified"
                              : "is-pending"
                          }
                        >
                          {
                            STATUS_LABELS[
                              row.classification.classificationStatus
                            ]
                          }
                        </small>
                      </span>
                    </button>
                  ))
                )}
              </div>
              <div className="admin-classification-pagination">
                <button
                  type="button"
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  disabled={page <= 1}
                >
                  이전
                </button>
                <span>
                  {page} / {pageCount}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPage((value) => Math.min(pageCount, value + 1))
                  }
                  disabled={page >= pageCount}
                >
                  다음
                </button>
              </div>
            </aside>

            <div className="admin-classification-detail">
              {!selected ? (
                <div className="admin-classification-detail-empty">
                  <strong>
                    {filter === "PENDING"
                      ? "모든 분류 작업을 완료했습니다."
                      : "영상을 선택해 주세요."}
                  </strong>
                  <span>
                    왼쪽 목록에서 검토할 영상을 선택하면 상세 정보가 표시됩니다.
                  </span>
                </div>
              ) : (
                <>
                  <div className="admin-classification-detail-heading">
                    <div>
                      <span className="admin-classification-eyebrow">
                        VIDEO REVIEW
                      </span>
                      <h3>{selected.video.title}</h3>
                      <p>
                        {selected.classification.rawExerciseName ||
                          "운동명 미등록"}
                      </p>
                    </div>
                    <div className="admin-classification-stepper">
                      <button
                        type="button"
                        onClick={() => moveSelection(-1)}
                        disabled={selectedIndex <= 0}
                      >
                        이전 영상
                      </button>
                      <span>
                        {selectedIndex + 1} / {filteredRows.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => moveSelection(1)}
                        disabled={
                          selectedIndex < 0 ||
                          selectedIndex >= filteredRows.length - 1
                        }
                      >
                        다음 영상
                      </button>
                    </div>
                  </div>
                  <video
                    key={selectedId}
                    controls
                    preload="metadata"
                    playsInline
                    src={referenceApi.adminClassificationVideoUrl(selectedId)}
                  />
                  <div className="admin-classification-status">
                    <span>
                      영상 검토 <strong>{videoStatus(selected.video)}</strong>
                    </span>
                    <span>
                      DB 분류{" "}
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

                  <section className="admin-classification-form">
                    <div className="admin-classification-section-heading">
                      <div>
                        <span className="admin-classification-eyebrow">
                          DATABASE LABEL
                        </span>
                        <h4>저장할 운동 분류</h4>
                      </div>
                      <small>최종 분류는 관리자가 확정합니다.</small>
                    </div>
                    <div className="admin-classification-form-fields">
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
                              busy ||
                              selected.video.processingStatus !== "READY"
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
                    </div>
                    {selected.video.processingStatus !== "READY" && (
                      <small>
                        YOLO 검토가 완료된 영상만 분류할 수 있습니다. 이
                        화면에서는 영상의 검토 결과를 변경하지 않습니다.
                      </small>
                    )}
                    <div className="admin-classification-actions">
                      <button
                        type="button"
                        className="admin-classification-save"
                        disabled={
                          busy || selected.video.processingStatus !== "READY"
                        }
                        onClick={saveClassification}
                      >
                        {busy
                          ? "저장 중…"
                          : selected.classification.classificationStatus ===
                              "CLASSIFIED"
                            ? "분류 변경 저장"
                            : "분류 저장 후 다음 영상"}
                      </button>
                      {selected.classification.classificationStatus ===
                        "CLASSIFIED" && <span>기존 분류를 수정합니다.</span>}
                    </div>
                  </section>

                  <details className="admin-classification-advanced">
                    <summary>
                      AI 분류 제안{" "}
                      <span>
                        {AI_STATUS_LABELS[selected.classification.aiStatus] ||
                          "상태 확인"}
                      </span>
                    </summary>
                    <div className="admin-classification-advanced-content">
                      <p>
                        추천 근거:{" "}
                        {SUGGESTION_SOURCES[selected.suggestion.source] ||
                          "없음"}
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
                              {(selected.suggestion.confidence * 100).toFixed(
                                0,
                              )}
                              % · 검증된 확률은 아닙니다.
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
                    </div>
                  </details>

                  <details
                    className="admin-classification-advanced"
                    onToggle={(event) =>
                      setSimilarityOpen(event.currentTarget.open)
                    }
                  >
                    <summary>
                      유사 운동 영상{" "}
                      <span>
                        {VECTOR_STATUS_LABELS[similarity?.status] ||
                          "검색 자료 확인"}
                      </span>
                    </summary>
                    <div className="admin-classification-advanced-content">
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
                              busy ||
                              selected.video.processingStatus !== "READY"
                            }
                            onClick={buildVector}
                          >
                            영상 특징 검색 자료 생성
                          </button>
                        )}
                    </div>
                  </details>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
