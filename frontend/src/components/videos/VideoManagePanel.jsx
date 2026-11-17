import { useEffect, useRef, useState } from "react";
import { referenceApi } from "../../services/references.js";
import { useAuth } from "../../context/authContext.js";
import BulkUploadPage from "../../pages/BulkUploadPage.jsx";
import {
  getThumbnail,
  saveThumbnail,
  removeThumbnail,
} from "../../services/thumbnails.js";
import styles from "./VideoManagePanel.module.css";

const MAX_SIZE = 200 * 1024 * 1024;
const MAX_SECONDS = 180;
const ALLOWED = ["mp4", "mov", "webm"];
const DIRECTIONS = [
  { value: "FRONT", label: "정면" },
  { value: "SIDE", label: "측면" },
  { value: "BACK", label: "후면" },
  { value: "DIAGONAL", label: "사선" },
];

function Icon({ name, size = 20 }) {
  const shapes = {
    upload: (
      <>
        <path d="M12 16V3m0 0L7 8m5-5 5 5" />
        <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
      </>
    ),
    video: (
      <>
        <rect x="3" y="5" width="15" height="14" rx="2" />
        <path d="m18 10 4-3v10l-4-3" />
      </>
    ),
    play: <path d="m9 6 10 6-10 6V6Z" />,
    edit: (
      <>
        <path d="M12 20h9" />
        <path d="m16 4 4 4-11 11H5v-4L16 4Z" />
        <path d="m14 6 4 4" />
      </>
    ),
    trash: (
      <>
        <path d="M4 7h16M10 4h4m4 3-1 13H7L6 7m4 4v6m4-6v6" />
      </>
    ),
    search: (
      <>
        <circle cx="10.7" cy="10.7" r="6.7" />
        <path d="m16 16 5 5" />
      </>
    ),
    close: <path d="M5 5 19 19M19 5 5 19" />,
    check: <path d="m4 12 5 5L20 6" />,
    refresh: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M5.5 9A7 7 0 0 1 18 6.5L20 12M4 12l2 5.5A7 7 0 0 0 18.5 15" />
      </>
    ),
    arrow: (
      <>
        <path d="M5 12h14m-6-6 6 6-6 6" />
      </>
    ),
    info: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5m0-8h.01" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    folder: (
      <>
        <path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9H3V7Z" />
      </>
    ),
    filter: (
      <>
        <path d="M4 7h16M7 12h10m-7 5h4" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {shapes[name]}
    </svg>
  );
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "길이 확인 중";
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function formatPrice(price) {
  return Number(price) === 0
    ? "무료"
    : `${Number(price).toLocaleString("ko-KR")}원`;
}

function getStatus(video) {
  if (video.hidden) return { label: "운영자에 의해 숨김", kind: "hidden" };
  if (video.processingStatus === "READY")
    return { label: "등록 완료 · 동작 분석 완료", kind: "ready" };
  if (video.processingStatus === "FAILED")
    return { label: "등록 완료 · 동작 분석 오류", kind: "failed" };
  return { label: "등록 완료 · 동작 분석 중", kind: "pending" };
}

/**
 * 전문가 영상 관리의 실제 작업 화면입니다.
 * 등록·목록·수정·삭제·재생은 기존 Spring Boot API와 연결합니다.
 * 로그인과 계정 권한은 계정 담당 영역입니다. YOLO 처리 상태는 서버 응답만 표시하며 화면에서 임의로 변경하지 않습니다.
 */
const FIELD_PLACEHOLDERS = {
  description:
    "\uc608: \ucd08\ubcf4\uc790\ub97c \uc704\ud55c \uae30\ubcf8 \uc2a4\ucffc\ud2b8 \uc790\uc138\ub97c \ub2e8\uacc4\ubcc4\ub85c \uc124\uba85\ud569\ub2c8\ub2e4.",
  keyPoints:
    "\uc608: \ud5c8\ub9ac\ub97c \uace7\uac8c \uc720\uc9c0\ud558\uace0 \ubb34\ub98e\uacfc \ubc1c\ub05d\uc758 \ubc29\ud5a5\uc744 \ub9de\ucdb0 \uc8fc\uc138\uc694.",
  filmingGuide:
    "\uc608: \uc804\uc2e0\uc774 \ubcf4\uc774\ub3c4\ub85d \uce74\uba54\ub77c\ub97c \uce21\uba74\uc5d0 \uace0\uc815\ud574 \uc8fc\uc138\uc694.",
  difficulty: "\uc608: \ucd08\uae09, \uc911\uae09, \uace0\uae09",
  filmingDirection: "\uc608: \uc815\uba74, \uce21\uba74, 45\ub3c4",
};
const OPTIONAL_FIELDS = [
  ["description", "영상 소개", 2000],
  ["keyPoints", "핵심 포인트", 1000],
  ["filmingGuide", "촬영 가이드", 1000],
  ["difficulty", "난이도", 40],
];
function OptionalDetails({ value, onChange }) {
  return (
    <div className={styles.optionalDetails}>
      <strong>운동 정보 · 선택 입력</strong>
      {OPTIONAL_FIELDS.map(([key, label, max]) => (
        <label key={key}>
          {label}
          {max > 40 ? (
            <textarea
              rows={key === "description" ? 3 : 2}
              maxLength={max}
              placeholder={FIELD_PLACEHOLDERS[key]}
              value={value[key] || ""}
              onChange={(e) =>
                onChange((v) => ({ ...v, [key]: e.target.value }))
              }
            />
          ) : (
            <input
              maxLength={max}
              placeholder={FIELD_PLACEHOLDERS[key]}
              value={value[key] || ""}
              onChange={(e) =>
                onChange((v) => ({ ...v, [key]: e.target.value }))
              }
            />
          )}
        </label>
      ))}
    </div>
  );
}

export default function VideoManagePanel() {
  const { member } = useAuth();
  const [uploadMode, setUploadMode] = useState("single");
  const fileInputRef = useRef(null);
  const currentFileUrl = useRef(null);
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [priceKrw, setPriceKrw] = useState("0");
  const [extras, setExtras] = useState({});
  const [filmingDirection, setFilmingDirection] = useState("");
  const [newExerciseName, setNewExerciseName] = useState("");
  const [editExerciseName, setEditExerciseName] = useState("");
  const [editDirection, setEditDirection] = useState("");
  const [editExtras, setEditExtras] = useState({});
  const [videoFile, setVideoFile] = useState(null);
  const [fileUrl, setFileUrl] = useState(null);
  const [duration, setDuration] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState("");
  const [newThumbnail, setNewThumbnail] = useState(null);
  const [thumbnailPreview, setThumbnailPreview] = useState(null);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPrice, setEditPrice] = useState("0");
  const [preview, setPreview] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [thumbnailVersion, setThumbnailVersion] = useState(0);

  // 진입할 때 실제 서버 목록을 읽습니다. 화면이 사라지면 응답을 반영하지 않습니다.
  useEffect(() => {
    let active = true;
    referenceApi
      .mine(member.memberId)
      .then((rows) => {
        if (active) {
          setVideos(rows);
          setLoading(false);
        }
      })
      .catch((error) => {
        if (active) {
          setListError(error.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [member.memberId]);

  // 자동 분석이 완료되면 사용자가 새로고침하지 않아도 상태가 변경됩니다.
  useEffect(() => {
    if (!videos.some((v) => v.processingStatus === "PROCESSING"))
      return undefined;
    const timer = window.setInterval(() => {
      referenceApi
        .mine(member.memberId)
        .then((rows) => {
          setVideos(rows);
        })
        .catch(() => {});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [videos, member.memberId]);

  // 사용자가 선택한 로컬 영상의 임시 미리보기 URL을 페이지 이탈 시 정리합니다.
  useEffect(
    () => () => {
      if (currentFileUrl.current) URL.revokeObjectURL(currentFileUrl.current);
    },
    [],
  );

  // 대화창에 있을 때 Esc를 눌러 닫습니다. 삭제는 반드시 확인 버튼을 눌러야 실행됩니다.
  useEffect(() => {
    if (!preview && !toDelete) return undefined;
    function onEscape(event) {
      if (event.key === "Escape" && !busy) {
        setPreview(null);
        setToDelete(null);
      }
    }
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [preview, toDelete, busy]);

  async function refresh() {
    try {
      const rows = await referenceApi.mine(member.memberId);
      setVideos(rows);
      setListError("");
    } catch (error) {
      setListError(error.message);
    }
  }

  function clearThumbnail() {
    setNewThumbnail(null);
    setThumbnailPreview(null);
  }
  function selectThumbnail(file) {
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 8 * 1024 * 1024
    ) {
      setNotice({
        type: "error",
        text: "JPG, PNG, WebP 이미지(8MB 이하)를 선택해 주세요.",
      });
      return;
    }
    setNewThumbnail(file);
    const reader = new FileReader();
    reader.onload = () => setThumbnailPreview(reader.result);
    reader.readAsDataURL(file);
  }
  function clearFile() {
    if (currentFileUrl.current) URL.revokeObjectURL(currentFileUrl.current);
    currentFileUrl.current = null;
    setVideoFile(null);
    setFileUrl(null);
    setDuration(null);
    setFileError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function acceptFile(file) {
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!ALLOWED.includes(ext)) {
      setFileError("MP4, MOV, WebM 영상만 등록할 수 있습니다.");
      return;
    }
    if (file.size === 0 || file.size > MAX_SIZE) {
      setFileError("파일 크기는 200MB 이하이며 비어 있지 않아야 합니다.");
      return;
    }
    clearFile();
    currentFileUrl.current = URL.createObjectURL(file);
    setFileUrl(currentFileUrl.current);
    setVideoFile(file);
    setDuration(null);
    setFileError("");
  }

  async function register(event) {
    event.preventDefault();
    if (!videoFile) {
      setFileError("등록할 영상 파일을 선택해 주세요.");
      return;
    }
    if (duration !== null && duration > MAX_SECONDS) {
      setFileError("영상은 3분 이내여야 합니다.");
      return;
    }
    if (!newExerciseName.trim() || !filmingDirection) {
      setNotice({ type: "error", text: "운동명과 촬영 방향을 입력해 주세요." });
      return;
    }
    const normalizedTitle = title.trim();
    if (!normalizedTitle || normalizedTitle.length > 120) {
      setNotice({
        type: "error",
        text: "영상 제목을 1~120자로 입력해 주세요.",
      });
      return;
    }
    if (!Number.isInteger(Number(priceKrw)) || Number(priceKrw) < 0) {
      setNotice({
        type: "error",
        text: "가격을 0원 이상의 정수로 입력해 주세요.",
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const created = await referenceApi.registerMine({
        expertId: member.memberId,
        video: videoFile,
        title: normalizedTitle,
        priceKrw: Number(priceKrw),
        newExerciseName: newExerciseName.trim(),
        filmingDirection,
        ...extras,
      });
      let thumbnailError = null;
      if (newThumbnail && created?.referenceId) {
        try {
          await saveThumbnail(created.referenceId, newThumbnail);
        } catch (error) {
          thumbnailError = error.message;
        }
      }
      clearThumbnail();
      clearFile();
      setTitle("");
      setPriceKrw("0");
      setExtras({});
      setNewExerciseName("");
      setFilmingDirection("");
      await refresh();
      setNotice(
        thumbnailError
          ? {
              type: "error",
              text: `영상은 등록됐지만 썸네일을 저장하지 못했습니다: ${thumbnailError}`,
            }
          : {
              type: "success",
              text: "영상이 등록됐습니다. 동작 분석이 끝나면 공개됩니다.",
            },
      );
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  function startEdit(video) {
    setEditing(video.referenceId);
    setEditTitle(video.title);
    setEditPrice(String(video.priceKrw));
    setEditExtras(
      Object.fromEntries(
        ["description", "keyPoints", "filmingGuide", "difficulty"].map(
          (key) => [key, video[key] || ""],
        ),
      ),
    );
    setEditExerciseName(video.rawExerciseName || "");
    setEditDirection(video.filmingDirection || "");
  }

  async function saveEdit(video) {
    if (
      !editTitle.trim() ||
      editTitle.trim().length > 120 ||
      !Number.isInteger(Number(editPrice)) ||
      Number(editPrice) < 0
    ) {
      setNotice({
        type: "error",
        text: "영상 제목과 가격을 다시 확인해 주세요.",
      });
      return;
    }
    setBusy(true);
    try {
      await referenceApi.updateMine(
        video.referenceId,
        {
          title: editTitle.trim(),
          priceKrw: Number(editPrice),
          newExerciseName: editExerciseName.trim() || undefined,
          filmingDirection: editDirection || undefined,
          ...editExtras,
        },
        member.memberId,
      );
      setEditing(null);
      await refresh();
      setNotice({ type: "success", text: "영상 정보가 수정됐습니다." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function changeThumbnail(video, file) {
    if (!file) return;
    try {
      await saveThumbnail(video.referenceId, file);
      setThumbnailVersion((n) => n + 1);
      setNotice({
        type: "success",
        text: "썸네일이 변경됐습니다. 현재 브라우저에 저장됩니다.",
      });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    }
  }
  async function confirmDelete() {
    if (!toDelete) return;
    setBusy(true);
    try {
      await referenceApi.deleteMine(toDelete.referenceId, member.memberId);
      removeThumbnail(toDelete.referenceId);
      setToDelete(null);
      setEditing(null);
      setPreview(null);
      await refresh();
      setNotice({ type: "success", text: "영상이 삭제됐습니다." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  const pendingCount = videos.filter(
    (v) => v.processingStatus === "PROCESSING",
  ).length;
  const readyCount = videos.filter(
    (v) => v.processingStatus === "READY" && !v.hidden,
  ).length;
  const filtered = videos.filter((v) => {
    const matchesText = [v.title, v.originalFileName].some((value) =>
      String(value ?? "")
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
    );
    const matchesStatus =
      filter === "all" ||
      (filter === "pending" && v.processingStatus === "PROCESSING") ||
      (filter === "ready" && v.processingStatus === "READY" && !v.hidden);
    return matchesText && matchesStatus;
  });

  return (
    <section className={styles.workspace}>
      <header className={styles.hero}>
        <div className={styles.heroText}>
          <div className={styles.eyebrow}>
            <span className={styles.spark} /> EXPERT WORKSPACE{" "}
            <span className={styles.heroSlash}>/</span> CONTENTS
          </div>
          <h1>
            콘텐츠 스튜디오<span className={styles.titleDot}>.</span>
          </h1>
          <p>영상을 등록하고 콘텐츠를 한곳에서 진행하세요.</p>
        </div>
        <div className={styles.heroMetrics} aria-label="콘텐츠 현황">
          <div>
            <span>전체 콘텐츠</span>
            <strong>{videos.length.toString().padStart(2, "0")}</strong>
            <small>등록된 영상</small>
          </div>
          <div>
            <span>동작 분석 중</span>
            <strong>{pendingCount.toString().padStart(2, "0")}</strong>
            <small>분석 준비 중</small>
          </div>
          <div>
            <span>등록 완료</span>
            <strong>{readyCount.toString().padStart(2, "0")}</strong>
            <small>사용 가능한 영상</small>
          </div>
        </div>
        <span className={styles.heroMark} aria-hidden="true">
          M.
        </span>
      </header>

      {notice && (
        <div
          role={notice.type === "error" ? "alert" : "status"}
          className={`${styles.notice} ${notice.type === "error" ? styles.noticeError : styles.noticeSuccess}`}
        >
          <Icon name={notice.type === "error" ? "info" : "check"} size={18} />
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="알림 닫기"
          >
            <Icon name="close" size={17} />
          </button>
        </div>
      )}

      <div
        className={
          uploadMode === "multiple"
            ? styles.multipleUploadGrid
            : styles.contentGrid
        }
      >
        <section
          className={styles.uploadColumn}
          id="new-reference"
          aria-label="새 영상 등록"
        >
          <div className={styles.sectionHeader}>
            <div>
              <div className={styles.sectionKicker}>CREATE CONTENT</div>
              <h2>새 영상 등록</h2>
              <p>촬영한 영상을 올리고 정보를 입력해 주세요.</p>
            </div>
          </div>

          <div
            className="commerce-upload-mode"
            role="group"
            aria-label="영상 등록 방식"
          >
            <button
              type="button"
              aria-pressed={uploadMode === "single"}
              onClick={() => setUploadMode("single")}
            >
              영상 1개 등록
            </button>
            <button
              type="button"
              aria-pressed={uploadMode === "multiple"}
              onClick={() => setUploadMode("multiple")}
            >
              영상 여러 개 등록
            </button>
          </div>
          <div
            className={uploadMode === "multiple" ? "" : "commerce-bulk-hidden"}
          >
            <BulkUploadPage onUploaded={refresh} />
          </div>
          {uploadMode === "single" && (
            <form onSubmit={register} className={styles.editor}>
              <div className={styles.fieldGroup}>
                <label className={styles.fieldTitle} htmlFor="reference-title">
                  영상 제목 <span className={styles.required}>*</span>
                </label>
                <input
                  id="reference-title"
                  className={styles.textInput}
                  placeholder="예: 초보자를 위한 정확한 푸시업 자세"
                  value={title}
                  maxLength={120}
                  required
                  onChange={(event) => setTitle(event.target.value)}
                />
                <div className={styles.fieldMeta}>
                  <span>영상의 특징이 드러나는 제목을 입력해 주세요.</span>
                  <span>{title.length}/120</span>
                </div>
              </div>

              <div className={styles.fieldGroup}>
                <label className={styles.fieldTitle} htmlFor="reference-price">
                  콘텐츠 가격 <span className={styles.required}>*</span>
                </label>
                <div className={styles.priceField}>
                  <input
                    id="reference-price"
                    type="number"
                    min="0"
                    step="1"
                    value={priceKrw}
                    required
                    onChange={(event) => setPriceKrw(event.target.value)}
                  />
                  <span>원</span>
                </div>
                <p className={styles.fieldHint}>
                  0원을 입력하면 무료 콘텐츠로 등록됩니다. 실제 결제 기능은 추후
                  연결됩니다.
                </p>
              </div>

              <div className={styles.fieldGroup}>
                <div className={styles.fieldTitle}>
                  영상 파일 <span className={styles.required}>*</span>
                </div>
                <input
                  ref={fileInputRef}
                  className={styles.visuallyHidden}
                  type="file"
                  accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
                  aria-label="영상 파일 선택"
                  onChange={(event) => acceptFile(event.target.files?.[0])}
                />
                {videoFile ? (
                  <div className={styles.fileSelected}>
                    <video
                      className={styles.localPreview}
                      src={fileUrl}
                      controls
                      playsInline
                      preload="metadata"
                      onLoadedMetadata={(event) => {
                        const seconds = event.currentTarget.duration;
                        if (Number.isFinite(seconds)) {
                          setDuration(seconds);
                          if (seconds > MAX_SECONDS)
                            setFileError(
                              "영상 길이가 3분을 초과합니다. 더 짧은 영상을 선택해 주세요.",
                            );
                        }
                      }}
                    />
                    <div className={styles.fileDetails}>
                      <div className={styles.fileDetailsIcon}>
                        <Icon name="video" size={20} />
                      </div>
                      <div className={styles.fileInfo}>
                        <strong title={videoFile.name}>{videoFile.name}</strong>
                        <small>
                          {(videoFile.size / (1024 * 1024)).toFixed(1)} MB ·{" "}
                          {formatDuration(duration)}
                        </small>
                      </div>
                      <button
                        type="button"
                        className={styles.iconButton}
                        onClick={clearFile}
                        aria-label="선택한 영상 제거"
                      >
                        <Icon name="close" size={18} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className={`${styles.dropzone} ${dragging ? styles.dropzoneActive : ""}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      setDragging(false);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragging(false);
                      acceptFile(e.dataTransfer.files?.[0]);
                    }}
                  >
                    <div className={styles.uploadIcon}>
                      <Icon name="upload" size={25} />
                    </div>
                    <strong>영상 파일을 이곳에 끌어다 놓으세요</strong>
                    <p>또는 클릭해서 파일을 선택할 수 있습니다.</p>
                    <span className={styles.fileSelect}>
                      파일 찾아보기 <Icon name="arrow" size={15} />
                    </span>
                    <small>
                      MP4 · MOV · WebM &nbsp; / &nbsp; 최대 200MB · 3분
                    </small>
                  </div>
                )}
                {fileError && (
                  <p className={styles.inputError} role="alert">
                    <Icon name="info" size={15} />
                    {fileError}
                  </p>
                )}
              </div>

              {videoFile && (
                <div className={styles.fieldGroup}>
                  <div className={styles.fieldTitle}>썸네일 이미지 (선택)</div>
                  <label className={styles.uploadThumbnailField}>
                    이미지 선택
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) => {
                        selectThumbnail(event.target.files?.[0]);
                        event.target.value = "";
                      }}
                    />
                  </label>
                  {thumbnailPreview && (
                    <div className={styles.newThumbnailPreview}>
                      <img
                        src={thumbnailPreview}
                        alt="선택한 썸네일 미리보기"
                      />
                      <button type="button" onClick={clearThumbnail}>
                        이미지 제거
                      </button>
                    </div>
                  )}
                  <p className={styles.fieldHint}>
                    권장 크기: 1280 × 720px (가로 16:9) · JPG, PNG, WebP · 최대
                    8MB
                    <br />
                    이미지가 다른 비율이면 가운데를 기준으로 잘립니다. 중요한
                    인물이나 글자는 중앙에 배치해 주세요.
                    <br />
                    썸네일은 선택사항이며, 등록 후에도 변경할 수 있습니다.
                  </p>
                </div>
              )}
              <div className={styles.fieldGroup}>
                <label
                  className={styles.fieldTitle}
                  htmlFor="reference-exercise"
                >
                  운동명 (분류 참고) <span className={styles.required}>*</span>
                </label>
                <input
                  id="reference-exercise"
                  className={styles.textInput}
                  maxLength={80}
                  required
                  placeholder="예: 스쿼트, 푸시업, 케틀벨 스윙"
                  value={newExerciseName}
                  onChange={(event) => setNewExerciseName(event.target.value)}
                />
                <p className={styles.fieldHint}>
                  운동명은 참고 정보로 저장됩니다. DB 운동군 분류는 관리자가
                  별도로 지정합니다.
                </p>
              </div>
              <div className={styles.fieldGroup}>
                <label
                  className={styles.fieldTitle}
                  htmlFor="reference-direction"
                >
                  촬영 방향 <span className={styles.required}>*</span>
                </label>
                <select
                  id="reference-direction"
                  className={styles.textInput}
                  value={filmingDirection}
                  required
                  onChange={(event) => setFilmingDirection(event.target.value)}
                >
                  <option value="">촬영 방향을 선택해 주세요</option>
                  {DIRECTIONS.map((direction) => (
                    <option key={direction.value} value={direction.value}>
                      {direction.label}
                    </option>
                  ))}
                </select>
                <p className={styles.fieldHint}>
                  분석 정확도를 위한 정보이며 게시물에는 표시되지 않습니다.
                </p>
              </div>
              <div className={styles.submitHelp}>
                <Icon name="info" size={17} />
                <p>
                  영상 업로드 후 동작을 자동으로 확인합니다. 확인이 어려우면
                  다시 촬영하도록 안내합니다.
                </p>
              </div>
              <OptionalDetails value={extras} onChange={setExtras} />
              <div className={styles.submitArea}>
                <button
                  type="submit"
                  className={styles.submitButton}
                  disabled={busy || !videoFile || Boolean(fileError)}
                >
                  {busy ? (
                    <span className={styles.spinner} />
                  ) : (
                    <Icon name="upload" size={18} />
                  )}
                  {busy ? "영상 등록 중..." : "영상 등록하기"}
                  {!busy && <Icon name="arrow" size={19} />}
                </button>
              </div>
            </form>
          )}
        </section>

        <section className={styles.libraryColumn} aria-label="내 영상 목록">
          <div className={styles.sectionHeader}>
            <div>
              <div className={styles.sectionKicker}>MY CONTENTS</div>
              <h2>
                내 영상 <span className={styles.count}>{videos.length}</span>
              </h2>
              <p>등록한 콘텐츠의 상태를 확인하고 정보를 관리하세요.</p>
            </div>
            <button
              type="button"
              title="영상 목록 새로고침"
              className={styles.refreshButton}
              onClick={refresh}
              disabled={busy || loading}
            >
              <Icon name="refresh" size={18} />
              <span>새로고침</span>
            </button>
          </div>

          <div className={styles.libraryToolbar}>
            <div className={styles.searchBox}>
              <Icon name="search" size={17} />
              <input
                aria-label="영상 검색"
                placeholder="영상 제목 검색"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query && (
                <button
                  type="button"
                  aria-label="검색어 지우기"
                  onClick={() => setQuery("")}
                >
                  <Icon name="close" size={15} />
                </button>
              )}
            </div>
            <div className={styles.tabs} aria-label="영상 상태 필터">
              {[
                { id: "all", label: "전체" },
                { id: "pending", label: "준비 대기" },
                { id: "ready", label: "준비 완료" },
              ].map((tab) => (
                <button
                  type="button"
                  key={tab.id}
                  aria-pressed={filter === tab.id}
                  className={filter === tab.id ? styles.tabActive : ""}
                  onClick={() => setFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {listError && (
            <div className={styles.listError} role="alert">
              <Icon name="info" size={19} /> 목록을 가져오지 못했습니다.{" "}
              {listError}
              <button type="button" onClick={refresh}>
                다시 시도
              </button>
            </div>
          )}

          {loading ? (
            <div className={styles.emptyList}>
              <span className={styles.spinner} />
              <p>등록한 영상을 불러오고 있습니다.</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className={styles.emptyList}>
              <div className={styles.emptyIcon}>
                <Icon name="folder" size={28} />
              </div>
              <h3>
                {query || filter !== "all"
                  ? "조건에 맞는 영상이 없습니다."
                  : "아직 등록한 영상이 없습니다."}
              </h3>
              <p>
                {query || filter !== "all"
                  ? "검색어 또는 상태 필터를 변경해 보세요."
                  : "첫 번째 영상을 등록하면 이곳에서 관리할 수 있습니다."}
              </p>
              {(query || filter !== "all") && (
                <button
                  type="button"
                  className={styles.resetFilter}
                  onClick={() => {
                    setQuery("");
                    setFilter("all");
                  }}
                >
                  필터 초기화
                </button>
              )}
            </div>
          ) : (
            <div className={styles.videoList}>
              {filtered.map((video, index) => {
                const status = getStatus(video);
                return (
                  <article key={video.referenceId} className={styles.videoCard}>
                    <div className={styles.videoThumb}>
                      {thumbnailVersion >= 0 &&
                        getThumbnail(video.referenceId) && (
                          <img
                            className={styles.customThumbnail}
                            src={getThumbnail(video.referenceId)}
                            alt=""
                          />
                        )}
                      <div className={styles.thumbAccent} aria-hidden="true" />
                      <span className={styles.thumbIndex}>
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <div className={styles.thumbCenter}>
                        <Icon name="play" size={23} />
                      </div>
                      <button
                        type="button"
                        className={styles.thumbPlay}
                        aria-label={video.title + " 재생"}
                        onClick={() => setPreview(video)}
                      >
                        <Icon name="play" size={17} />
                      </button>
                    </div>

                    <div className={styles.videoBody}>
                      <div className={styles.videoTopLine}>
                        <span
                          className={`${styles.statusTag} ${styles[status.kind]}`}
                        >
                          <span /> {status.label}
                        </span>
                        {video.hidden && (
                          <button
                            type="button"
                            disabled
                            title="문의 기능 준비 중"
                            className={styles.inquiryButton}
                          >
                            문의하기
                          </button>
                        )}
                      </div>
                      <h3 title={video.title}>{video.title}</h3>

                      {video.processingStatus === "FAILED" && (
                        <p role="alert" className={styles.inputError}>
                          {video.poseError ||
                            "동작을 확인할 수 없습니다. 다시 촬영해 주세요."}
                        </p>
                      )}
                      <div className={styles.videoMeta}>
                        <span>{formatDuration(video.durationSeconds)}</span>
                        <i aria-hidden="true">·</i>
                        <strong>{formatPrice(video.priceKrw)}</strong>
                      </div>
                      <div className={styles.videoActions}>
                        <label className={styles.thumbnailUpload}>
                          썸네일 변경
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(event) => {
                              changeThumbnail(video, event.target.files?.[0]);
                              event.target.value = "";
                            }}
                          />
                        </label>
                        <button type="button" onClick={() => startEdit(video)}>
                          <Icon name="edit" size={16} /> 수정
                        </button>
                        <button
                          type="button"
                          className={styles.dangerAction}
                          onClick={() => setToDelete(video)}
                        >
                          <Icon name="trash" size={16} /> 삭제
                        </button>
                      </div>
                      {editing === video.referenceId && (
                        <div className={styles.inlineEdit}>
                          <label>
                            운동명 (분류 참고)
                            <input
                              maxLength={80}
                              value={editExerciseName}
                              onChange={(event) =>
                                setEditExerciseName(event.target.value)
                              }
                              placeholder="운동명을 입력하세요"
                            />
                          </label>
                          <label>
                            촬영 방향
                            <select
                              value={editDirection}
                              onChange={(event) =>
                                setEditDirection(event.target.value)
                              }
                            >
                              <option value="">미지정</option>
                              {DIRECTIONS.map((direction) => (
                                <option
                                  key={direction.value}
                                  value={direction.value}
                                >
                                  {direction.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <OptionalDetails
                            value={editExtras}
                            onChange={setEditExtras}
                          />
                          <label>
                            영상 제목
                            <input
                              autoFocus
                              value={editTitle}
                              maxLength={120}
                              onChange={(event) =>
                                setEditTitle(event.target.value)
                              }
                            />
                          </label>
                          <label>
                            가격 (원)
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={editPrice}
                              onChange={(event) =>
                                setEditPrice(event.target.value)
                              }
                            />
                          </label>
                          <div>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => saveEdit(video)}
                            >
                              변경사항 저장
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setEditing(null)}
                            >
                              취소
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <div className={styles.listFootnote}>
            <Icon name="info" size={16} />
            <p>
              영상 등록과 운동 분류는 별도로 처리됩니다. 운동 종류 분류 및
              정리는 운영자 대시보드에서 진행합니다.
            </p>
          </div>
        </section>
      </div>

      {preview && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPreview(null);
          }}
        >
          <section
            className={styles.previewModal}
            role="dialog"
            aria-modal="true"
            aria-label="영상 미리보기"
          >
            <div className={styles.modalHeader}>
              <div>
                <span>VIDEO PREVIEW</span>
                <h2>{preview.title}</h2>
              </div>
              <button
                type="button"
                aria-label="미리보기 닫기"
                onClick={() => setPreview(null)}
              >
                <Icon name="close" size={20} />
              </button>
            </div>
            <video
              src={referenceApi.previewUrl(
                preview.referenceId,
                member.memberId,
              )}
              controls
              playsInline
              autoPlay
            />
            <div className={styles.previewInfo}>
              <span>{formatDuration(preview.durationSeconds)}</span>
              <span>{formatPrice(preview.priceKrw)}</span>
            </div>
          </section>
        </div>
      )}

      {toDelete && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) setToDelete(null);
          }}
        >
          <section
            className={styles.deleteModal}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-reference-title"
            aria-describedby="delete-reference-description"
          >
            <div className={styles.deleteIcon}>
              <Icon name="trash" size={22} />
            </div>
            <h2 id="delete-reference-title">영상을 삭제하시겠습니까?</h2>
            <p id="delete-reference-description">
              <strong>{toDelete.title}</strong> 영상과 원본 파일이 영구
              삭제됩니다. 삭제 후에는 복구할 수 없습니다.
            </p>
            <div className={styles.deleteButtons}>
              <button
                type="button"
                disabled={busy}
                onClick={() => setToDelete(null)}
              >
                취소
              </button>
              <button type="button" disabled={busy} onClick={confirmDelete}>
                {busy ? "삭제 중..." : "영상 삭제"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
