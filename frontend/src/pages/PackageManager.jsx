import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../context/authContext.js";
import { referenceApi } from "../services/references.js";
import { commerceApi } from "../services/commerce.js";
import {
  packageThumbnailUrl,
  savePackageThumbnail,
  saveThumbnail,
} from "../services/thumbnails.js";
import {
  MAX_PACKAGE_VIDEOS,
  emptyStackVideo,
  saveStackPackage,
  validateStack,
} from "../services/packageStack.js";
import {
  VideoTitleField,
  VideoFilePicker,
  VideoExerciseField,
  VideoDirectionField,
  VideoOptionalFields,
} from "../components/videos/VideoRegistrationFields.jsx";
import videoStyles from "../components/videos/VideoManagePanel.module.css";
import "./Commerce.css";

export default function PackageManager({ editRequest = null }) {
  const { member } = useAuth();
  const nextKey = useRef(1);
  const lastEditRequest = useRef(null);
  const [rows, setRows] = useState([emptyStackVideo(0)]);
  const [activeKey, setActiveKey] = useState(0);
  const [packages, setPackages] = useState([]);
  const [library, setLibrary] = useState([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priceKrw, setPriceKrw] = useState("0");
  const [editingId, setEditingId] = useState(null);
  const [newPrices, setNewPrices] = useState({});
  const [thumbnailRevision, setThumbnailRevision] = useState(0);
  const [packageCover, setPackageCover] = useState(null);
  const [packageCoverPreview, setPackageCoverPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(
    () => () => {
      if (packageCoverPreview.startsWith("blob:"))
        URL.revokeObjectURL(packageCoverPreview);
    },
    [packageCoverPreview],
  );

  async function refresh() {
    const [newPackages, newLibrary] = await Promise.all([
      commerceApi.mine(),
      commerceApi.myVideos(),
    ]);
    setPackages(newPackages);
    setLibrary(newLibrary);
  }

  useEffect(() => {
    let active = true;
    Promise.all([commerceApi.mine(), commerceApi.myVideos()])
      .then(([items, videos]) => {
        if (active) {
          setPackages(items);
          setLibrary(videos);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);

  function updateRow(key, patch) {
    setRows((old) =>
      old.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  function addVideo() {
    if (rows.length >= MAX_PACKAGE_VIDEOS || busy) return;
    const key = nextKey.current++;
    setRows((old) => [...old, emptyStackVideo(key)]);
    setActiveKey(key);
  }

  function moveVideo(key, offset) {
    setRows((old) => {
      const list = [...old];
      const current = list.findIndex((row) => row.key === key);
      const target = current + offset;
      if (current < 0 || target < 0 || target >= list.length) return old;
      [list[current], list[target]] = [list[target], list[current]];
      return list;
    });
  }

  function reset() {
    const key = nextKey.current++;
    setRows([emptyStackVideo(key)]);
    setActiveKey(key);
    setTitle("");
    setDescription("");
    setPriceKrw("0");
    setEditingId(null);
    setPackageCover(null);
    setPackageCoverPreview("");
  }

  const edit = useCallback(
    (item) => {
      if (busy) return;
      setEditingId(item.packageId);
      setPackageCover(null);
      setPackageCoverPreview(packageThumbnailUrl(item.packageId));
      setTitle(item.title);
      setDescription(item.description);
      setPriceKrw(String(item.priceKrw));
      const firstKey = nextKey.current;
      setActiveKey(firstKey);
      setRows(
        item.videos.map((video) => ({
          ...emptyStackVideo(nextKey.current++),
          title: video.title,
          referenceId: video.referenceId,
          direction: video.filmingDirection || "SIDE",
          status:
            video.processingStatus === "READY" ? "준비 완료" : "분석 진행 중",
        })),
      );
      setError("");
      setNotice("");
      document
        .getElementById("package-editor")
        ?.scrollIntoView({ behavior: "smooth" });
    },
    [busy],
  );

  useEffect(() => {
    if (!editRequest || editRequest.requestedAt === lastEditRequest.current)
      return undefined;
    const target = packages.find((item) => item.packageId === editRequest.id);
    if (!target) return undefined;
    lastEditRequest.current = editRequest.requestedAt;
    queueMicrotask(() => edit(target));
    return undefined;
  }, [editRequest, packages, edit]);

  async function save(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!member) {
      setError("로그인 후 패키지를 등록해 주세요.");
      return;
    }
    const problem = validateStack(rows);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      const saved = await saveStackPackage({
        rows,
        title,
        description,
        priceKrw,
        editingId,
        cleanupUploaded: (referenceId) =>
          referenceApi.deleteMine(referenceId, member.memberId),
        upload: async (row) => {
          const created = await referenceApi.registerMine({
            video: row.file,
            title: row.title.trim(),
            newExerciseName: row.exercise.trim(),
            filmingDirection: row.direction,
            description: row.description,
            keyPoints: row.keyPoints,
            filmingGuide: row.filmingGuide,
            difficulty: row.difficulty,
            priceKrw: 0,
            packageUpload: true,
            expertId: member.memberId,
          });
          if (row.thumbnail && created?.referenceId) {
            try {
              await saveThumbnail(created.referenceId, row.thumbnail);
            } catch (imageError) {
              updateRow(row.key, { thumbnailError: imageError.message });
            }
          }
          return created;
        },
        create: (payload) => commerceApi.create(payload),
        update: (id, payload) => commerceApi.update(id, payload),
        onRow: updateRow,
      });
      let coverError = null;
      if (packageCover) {
        try {
          await savePackageThumbnail(saved.packageId, packageCover);
          setThumbnailRevision((value) => value + 1);
        } catch (failure) {
          coverError = failure.message;
        }
      }
      reset();
      await refresh();
      if (coverError)
        setError(
          `패키지는 저장됐지만 대표 이미지 업로드에 실패했습니다: ${coverError}`,
        );
      setNotice(
        `"${saved.title}" 패키지가 임시저장되었습니다. 영상 분석 완료 후 판매 등록하세요.`,
      );
    } catch (failure) {
      setError(failure.message || "저장에 실패했습니다. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  async function action(task, message) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await task();
      await refresh();
      setNotice(message);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function selectExisting(key, referenceId) {
    if (!referenceId) {
      updateRow(key, {
        referenceId: null,
        title: "",
        file: null,
        status: "대기",
        error: "",
      });
      return;
    }
    const video = library.find((item) => item.reference_id === referenceId);
    if (!video) return;
    updateRow(key, {
      referenceId,
      file: null,
      title: video.title,
      direction: video.filming_direction || "SIDE",
      status:
        video.processing_status === "READY" ? "준비 완료" : "분석 진행 중",
      error: "",
    });
  }

  return (
    <section className="commerce-panel" aria-label="패키지 상품 관리">
      {error && (
        <p className="commerce-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="commerce-success" role="status">
          {notice}
        </p>
      )}

      <form
        id="package-editor"
        onSubmit={save}
        className="commerce-stack commerce-unified-editor"
      >
        <h3>{editingId ? "패키지 상품 수정" : "패키지 상품 정보"}</h3>
        <div className="commerce-form-grid">
          <label>
            상품명
            <input
              required
              maxLength={120}
              value={title}
              disabled={busy}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 스쿼트 마스터 클래스"
            />
          </label>
          <label>
            패키지 판매 가격 (원)
            <input
              required
              type="number"
              min="0"
              step="1"
              value={priceKrw}
              disabled={busy}
              onChange={(e) => setPriceKrw(e.target.value)}
            />
          </label>
        </div>
        <label>
          상품 소개
          <textarea
            rows={3}
            maxLength={2000}
            value={description}
            disabled={busy}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="패키지에 포함된 운동과 학습 내용을 설명하세요."
          />
        </label>
        <div className="commerce-package-cover-field">
          <label htmlFor="package-cover-input">패키지 대표 이미지 (선택)</label>
          <input
            id="package-cover-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0] || null;
              if (
                file &&
                (!["image/jpeg", "image/png", "image/webp"].includes(
                  file.type,
                ) ||
                  file.size > 8 * 1024 * 1024)
              ) {
                setError(
                  "대표 이미지는 JPG, PNG, WebP 형식이며 8MB 이하여야 합니다.",
                );
                event.target.value = "";
                return;
              }
              setError("");
              setPackageCover(file);
              setPackageCoverPreview(file ? URL.createObjectURL(file) : "");
            }}
          />
          {packageCoverPreview && (
            <img src={packageCoverPreview} alt="패키지 대표 이미지 미리보기" />
          )}
          <small>
            권장 16:9 · JPG / PNG / WebP · 최대 8MB. 패키지 저장 시 함께
            등록됩니다.
          </small>
        </div>
        <div className="commerce-stack-heading">
          <div>
            <h3>
              포함 영상{" "}
              <span className="commerce-muted">({rows.length}개)</span>
            </h3>
            <p className="commerce-muted">
              + 버튼으로 영상을 추가하고 위·아래 버튼으로 순서를 정합니다.
            </p>
          </div>
        </div>
        <div
          className="commerce-sheet-tabs"
          role="tablist"
          aria-label="패키지 영상 시트"
        >
          {rows.map((row, index) => (
            <button
              type="button"
              role="tab"
              key={row.key}
              aria-selected={activeKey === row.key}
              onClick={() => setActiveKey(row.key)}
            >
              {index + 1}. {row.title.trim() || `영상 ${index + 1}`}
              {row.referenceId ? " ✓" : row.file ? " •" : ""}
            </button>
          ))}
          <button
            type="button"
            className="commerce-sheet-plus"
            onClick={addVideo}
            disabled={busy || rows.length >= MAX_PACKAGE_VIDEOS}
            aria-label="영상 시트 추가"
          >
            + 영상 추가
          </button>
        </div>
        <div className="commerce-video-stack">
          {rows.map((row, index) => (
            <article
              key={row.key}
              hidden={activeKey !== row.key}
              className="commerce-stack-card"
            >
              <div className="commerce-row-header">
                <strong>{index + 1}번째 영상</strong>
                <span className="commerce-muted">{row.status}</span>
                <div className="commerce-toolbar">
                  <button
                    type="button"
                    disabled={busy || index === 0}
                    onClick={() => moveVideo(row.key, -1)}
                    aria-label={`${index + 1}번째 영상 위로 이동`}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={busy || index === rows.length - 1}
                    onClick={() => moveVideo(row.key, 1)}
                    aria-label={`${index + 1}번째 영상 아래로 이동`}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    disabled={busy || rows.length === 1}
                    onClick={() => {
                      const remaining = rows.filter(
                        (item) => item.key !== row.key,
                      );
                      setRows(remaining);
                      setActiveKey(
                        remaining[Math.min(index, remaining.length - 1)].key,
                      );
                    }}
                  >
                    제거
                  </button>
                </div>
              </div>
              <div className={videoStyles.editor}>
                <VideoTitleField
                  id={`package-video-title-${row.key}`}
                  value={row.title}
                  disabled={
                    busy || activeKey !== row.key || Boolean(row.referenceId)
                  }
                  onChange={(value) => updateRow(row.key, { title: value })}
                />
                {row.referenceId ? (
                  <div className={videoStyles.fieldGroup}>
                    <strong className={videoStyles.fieldTitle}>
                      연결된 영상
                    </strong>
                    <p className={videoStyles.fieldHint}>
                      이미 등록된 영상입니다. 파일을 다시 업로드하지 않습니다.
                    </p>
                  </div>
                ) : (
                  <VideoFilePicker
                    file={row.file}
                    disabled={busy}
                    duration={row.duration}
                    error={row.fileError}
                    onFile={(file) =>
                      updateRow(row.key, {
                        file,
                        fileError: "",
                        title:
                          row.title ||
                          file.name
                            .replace(/\.[^.]+$/, "")
                            .replace(/[_-]+/g, " "),
                      })
                    }
                    onClear={() =>
                      updateRow(row.key, {
                        file: null,
                        duration: null,
                        fileError: "",
                      })
                    }
                    onMetadata={(duration) =>
                      updateRow(row.key, {
                        duration,
                        fileError:
                          Number.isFinite(duration) && duration > 180
                            ? "영상 길이가 3분을 초과합니다. 더 짧은 영상을 선택해 주세요."
                            : "",
                      })
                    }
                  />
                )}
                {!row.referenceId && library.length > 0 && (
                  <label className="commerce-existing-video">
                    또는 등록된 영상 가져오기
                    <select
                      value=""
                      disabled={busy}
                      onChange={(event) =>
                        selectExisting(row.key, event.target.value)
                      }
                    >
                      <option value="">기존 영상 선택</option>
                      {library
                        .filter(
                          (v) =>
                            !v.hidden &&
                            !rows.some((r) => r.referenceId === v.reference_id),
                        )
                        .map((v) => (
                          <option key={v.reference_id} value={v.reference_id}>
                            {v.title}
                          </option>
                        ))}
                    </select>
                  </label>
                )}

                {!row.referenceId && (
                  <>
                    <label className={videoStyles.uploadThumbnailField}>
                      영상 대표 이미지 (선택)
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={busy}
                        onChange={(event) => {
                          const file = event.target.files?.[0] || null;
                          updateRow(row.key, { thumbnail: file });
                        }}
                      />
                    </label>
                    {row.thumbnail && (
                      <p className={videoStyles.fieldHint}>
                        선택된 이미지: {row.thumbnail.name}
                      </p>
                    )}
                    <VideoExerciseField
                      id={`package-video-exercise-${row.key}`}
                      value={row.exercise}
                      disabled={busy || activeKey !== row.key}
                      onChange={(value) =>
                        updateRow(row.key, { exercise: value })
                      }
                    />
                    <VideoDirectionField
                      id={`package-video-direction-${row.key}`}
                      value={row.direction}
                      disabled={busy || activeKey !== row.key}
                      onChange={(value) =>
                        updateRow(row.key, { direction: value })
                      }
                    />
                    <details className="commerce-video-extras">
                      <summary>운동 설명 및 상세 입력 (선택)</summary>
                      <VideoOptionalFields
                        value={row}
                        disabled={busy}
                        onChange={(value) => updateRow(row.key, value)}
                      />
                    </details>
                  </>
                )}
              </div>
              {row.thumbnailError && (
                <p className="commerce-error">
                  영상은 등록됐지만 대표 이미지 저장에 실패했습니다:{" "}
                  {row.thumbnailError}
                </p>
              )}
              {row.error && <p className="commerce-error">{row.error}</p>}
            </article>
          ))}
        </div>
        <p className="commerce-muted">
          각 영상은 개별로 YOLO 분석되며, 패키지 안에서는 하나의 게시물로
          판매됩니다. 업로드에 실패하면 성공한 영상은 다시 업로드하지 않고
          이어서 저장할 수 있습니다.
        </p>
        <div className="commerce-toolbar">
          <button type="submit" className="button dark" disabled={busy}>
            {busy
              ? "영상 업로드 및 상품 저장 중..."
              : editingId
                ? "패키지 수정 저장"
                : "패키지 상품 임시저장"}
          </button>
          {editingId && (
            <button type="button" disabled={busy} onClick={reset}>
              새 패키지 만들기
            </button>
          )}
        </div>
      </form>

      <details className="commerce-existing-packages">
        <summary>등록된 패키지 관리 ({packages.length})</summary>
        <div className="commerce-stack-heading">
          <h3>등록된 패키지</h3>
          <button
            type="button"
            disabled={busy}
            onClick={() => void action(refresh, "목록을 새로고침했습니다.")}
          >
            새로고침
          </button>
        </div>
        <div className="commerce-grid">
          {packages.map((item) => {
            const ready = item.videos.every(
              (video) => video.processingStatus === "READY",
            );
            return (
              <article key={item.packageId} className="commerce-product">
                <img
                  src={
                    packageThumbnailUrl(item.packageId) +
                    "?v=" +
                    thumbnailRevision
                  }
                  className="commerce-cover"
                  alt=""
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
                <h3>{item.title}</h3>
                <div className="commerce-muted">
                  {item.publicationStatus === "PUBLISHED"
                    ? "판매 중"
                    : item.publicationStatus === "ARCHIVED"
                      ? "판매 중단"
                      : "임시저장"}
                  {" · "}
                  {item.videos.length}개 영상 ·{" "}
                  {ready ? "분석 준비 완료" : "일부 분석 진행 중"}
                </div>
                <strong>{item.priceKrw.toLocaleString("ko-KR")}원</strong>
                <label className="commerce-muted">
                  패키지 대표 이미지
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={busy}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file)
                        void action(async () => {
                          await savePackageThumbnail(item.packageId, file);
                          setThumbnailRevision((v) => v + 1);
                        }, "대표 이미지가 저장되었습니다.");
                      event.target.value = "";
                    }}
                  />
                </label>
                {item.publicationStatus === "PUBLISHED" && (
                  <div className="commerce-form-grid">
                    <label>
                      판매 가격 변경
                      <input
                        type="number"
                        min="0"
                        step="1"
                        disabled={busy}
                        value={
                          newPrices[item.packageId] ?? String(item.priceKrw)
                        }
                        onChange={(e) =>
                          setNewPrices((old) => ({
                            ...old,
                            [item.packageId]: e.target.value,
                          }))
                        }
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void action(
                          () =>
                            commerceApi.updatePrice(
                              item.packageId,
                              Number(
                                newPrices[item.packageId] ?? item.priceKrw,
                              ),
                            ),
                          "가격을 변경했습니다. 기존 구매 가격은 유지됩니다.",
                        )
                      }
                    >
                      가격 적용
                    </button>
                  </div>
                )}
                <div className="commerce-toolbar">
                  {item.publicationStatus !== "ARCHIVED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => edit(item)}
                    >
                      구성 편집
                    </button>
                  )}
                  {item.publicationStatus === "DRAFT" && (
                    <button
                      type="button"
                      disabled={busy || !ready}
                      title={
                        !ready
                          ? "포함된 영상의 분석이 완료되어야 판매할 수 있습니다."
                          : ""
                      }
                      onClick={() =>
                        void action(
                          () => commerceApi.publish(item.packageId),
                          "패키지 상품을 판매 등록했습니다.",
                        )
                      }
                    >
                      판매 등록
                    </button>
                  )}
                  {item.publicationStatus === "PUBLISHED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void action(
                          () => commerceApi.archive(item.packageId),
                          "판매를 중단했습니다. 기존 구매자의 권한은 유지됩니다.",
                        )
                      }
                    >
                      판매 중단
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        {packages.length === 0 && (
          <p className="commerce-muted">등록된 패키지가 없습니다.</p>
        )}
      </details>
    </section>
  );
}
