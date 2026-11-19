import { useEffect, useRef, useState } from "react";
import styles from "./VideoManagePanel.module.css";

const DIRECTIONS = [
  ["FRONT", "정면"],
  ["SIDE", "측면"],
  ["BACK", "후면"],
  ["DIAGONAL", "사선"],
];

const FIELDS = [
  [
    "description",
    "영상 소개",
    2000,
    "운동의 목적과 구성 내용을 설명해 주세요.",
  ],
  ["keyPoints", "자세 핵심 포인트", 1000, "정확한 자세를 위한 핵심 사항"],
  ["filmingGuide", "촬영 안내", 1000, "전신이 보이도록 촬영하는 방법"],
  ["difficulty", "난이도", 40, "예: 초급, 중급, 고급"],
];

export function VideoTitleField({ id, value, onChange, disabled = false }) {
  return (
    <div className={styles.fieldGroup}>
      <label className={styles.fieldTitle} htmlFor={id}>
        영상 제목 <span className={styles.required}>*</span>
      </label>
      <input
        id={id}
        className={styles.textInput}
        placeholder="예: 초보자를 위한 정확한 푸시업 자세"
        value={value}
        maxLength={120}
        required
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className={styles.fieldMeta}>
        <span>영상의 특징이 드러나는 제목을 입력해 주세요.</span>
        <span>{value.length}/120</span>
      </div>
    </div>
  );
}

export function VideoExerciseField({ id, value, onChange, disabled = false }) {
  return (
    <div className={styles.fieldGroup}>
      <label className={styles.fieldTitle} htmlFor={id}>
        운동명 (분류 이름) <span className={styles.required}>*</span>
      </label>
      <input
        id={id}
        className={styles.textInput}
        maxLength={80}
        required
        disabled={disabled}
        placeholder="예: 스쿼트, 푸시업, 플랭크"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <p className={styles.fieldHint}>운동명에 따라 영상이 분류됩니다.</p>
    </div>
  );
}

export function VideoDirectionField({ id, value, onChange, disabled = false }) {
  return (
    <div className={styles.fieldGroup}>
      <label className={styles.fieldTitle} htmlFor={id}>
        촬영 방향 <span className={styles.required}>*</span>
      </label>
      <select
        id={id}
        className={styles.textInput}
        value={value}
        required
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">촬영 방향을 선택해 주세요</option>
        {DIRECTIONS.map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
      <p className={styles.fieldHint}>
        분석 정확도를 위한 정보이며 게시물에는 표시되지 않습니다.
      </p>
    </div>
  );
}

export function VideoOptionalFields({ value, onChange, disabled = false }) {
  return (
    <div className={styles.optionalDetails}>
      <strong>운동 설명 및 상세 입력</strong>
      {FIELDS.map(([key, label, limit, placeholder]) => (
        <label key={key}>
          {label}
          {limit > 40 ? (
            <textarea
              rows={key === "description" ? 3 : 2}
              maxLength={limit}
              placeholder={placeholder}
              value={value[key] || ""}
              disabled={disabled}
              onChange={(event) =>
                onChange({ ...value, [key]: event.target.value })
              }
            />
          ) : (
            <input
              maxLength={limit}
              placeholder={placeholder}
              value={value[key] || ""}
              disabled={disabled}
              onChange={(event) =>
                onChange({ ...value, [key]: event.target.value })
              }
            />
          )}
        </label>
      ))}
    </div>
  );
}

export function VideoFilePicker({
  file,
  onFile,
  onClear,
  disabled = false,
  error = "",
  fileUrl,
  duration,
  onMetadata,
}) {
  const ref = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [localUrl, setLocalUrl] = useState(null);
  useEffect(
    () => () => {
      if (localUrl) URL.revokeObjectURL(localUrl);
    },
    [localUrl],
  );

  function select(fileValue) {
    if (disabled || !fileValue) return;
    if (!fileUrl) setLocalUrl(URL.createObjectURL(fileValue));
    onFile(fileValue);
  }
  return (
    <div className={styles.fieldGroup}>
      <div className={styles.fieldTitle}>
        영상 파일 <span className={styles.required}>*</span>
      </div>
      <input
        ref={ref}
        className={styles.visuallyHidden}
        type="file"
        accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
        aria-label="영상 파일 선택"
        disabled={disabled}
        onChange={(event) => select(event.target.files?.[0])}
      />
      {file ? (
        <div className={styles.fileSelected}>
          <video
            className={styles.localPreview}
            src={fileUrl || localUrl || undefined}
            controls
            playsInline
            preload="metadata"
            onLoadedMetadata={(event) =>
              onMetadata?.(event.currentTarget.duration)
            }
          />
          <div className={styles.fileDetails}>
            <div className={styles.fileDetailsIcon}>▶</div>
            <div className={styles.fileInfo}>
              <strong title={file.name}>{file.name}</strong>
              <small>
                {(file.size / (1024 * 1024)).toFixed(1)} MB
                {Number.isFinite(duration)
                  ? ` · ${Math.floor(duration / 60)}:${String(Math.round(duration % 60)).padStart(2, "0")}`
                  : ""}
              </small>
            </div>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="영상 파일 제거"
              disabled={disabled}
              onClick={() => {
                onClear();
                if (ref.current) ref.current.value = "";
              }}
            >
              ×
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`${styles.dropzone} ${dragging ? styles.dropzoneActive : ""}`}
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-label="영상 파일 업로드"
          onClick={() => {
            if (!disabled) ref.current?.click();
          }}
          onKeyDown={(event) => {
            if (!disabled && (event.key === "Enter" || event.key === " ")) {
              event.preventDefault();
              ref.current?.click();
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            select(event.dataTransfer.files?.[0]);
          }}
        >
          <div className={styles.uploadIcon}>↑</div>
          <strong>영상 파일을 이곳에 끌어다 놓으세요</strong>
          <p>또는 클릭해서 파일을 선택할 수 있습니다.</p>
          <span className={styles.fileSelect}>파일 찾아보기 ↗</span>
          <small>MP4 · MOV · WebM / 최대 200MB · 3분</small>
        </div>
      )}
      {error && (
        <p className={styles.inputError} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
