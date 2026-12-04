import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { analysisApi, precisionAnalysisApi } from "../services/analyses.js";
import {
  comparisonOutcome,
  withSubmissionLock,
} from "../services/comparisonOutcome.js";
import {
  analysisStatusLabels,
  isAnalysisTerminal,
} from "../services/analysisStatuses.js";
import { isUsableCommonReference } from "../services/analysisReport.js";
import { referenceApi } from "../services/references.js";
import { commerceApi } from "../services/commerce.js";
import { useAuth } from "../context/authContext.js";
import LoginRequiredNotice from "../components/members/LoginRequiredNotice.jsx";
import useLoginReturn from "../components/useLoginReturn.js";
import {
  getAnalysisVideoReturnPath,
  isLoginReturnId,
} from "./memberNavigation.js";
import styles from "./ComparePage.module.css";

const MAX_FILE_BYTES = 200 * 1024 * 1024;
const acceptedExtensions = /\.(mp4|mov|webm)$/i;

function AnalysisBreadcrumb({ videoPath, videoState, analysisPath }) {
  return (
    <nav className={styles.breadcrumb} aria-label="Breadcrumb">
      <Link to="/library">LIBRARY</Link>
      <span aria-hidden="true">/</span>
      <Link to={videoPath} state={videoState}>
        VIDEO
      </Link>
      <span aria-hidden="true">/</span>
      <Link to={analysisPath} aria-current="page">
        ANALYSIS
      </Link>
    </nav>
  );
}

// Exported for the precision eligibility contract test.
// oxlint-disable-next-line react/only-export-components
export function isUsablePrecisionReference(reference, accessible = undefined) {
  return (
    isUsableCommonReference(reference, accessible) &&
    ["SQUAT", "PLANK"].includes(reference.exerciseId)
  );
}

// Keep UI eligibility and submission routing on the same loaded reference.
// oxlint-disable-next-line react/only-export-components
export function getComparisonSetup(state, referenceId, requestedMode) {
  const loading = state.referenceId !== referenceId || state.loading;
  const reference = loading ? null : state.reference;
  const precision =
    reference?.exerciseId === "SQUAT" || requestedMode === "PRECISION";
  const usable = precision
    ? isUsablePrecisionReference(reference, state.access)
    : isUsableCommonReference(reference, state.access);
  return {
    reference,
    loading,
    precision,
    usable,
    api: precision ? precisionAnalysisApi : analysisApi,
  };
}

// oxlint-disable-next-line react/only-export-components
export function getComparisonError(error, precision) {
  if (
    precision &&
    error?.status === 409 &&
    error.message ===
      "Squat precision reference profile must be prepared first."
  ) {
    return "스쿼트 기준 프로필이 아직 준비되지 않았습니다. 준비가 완료된 후 다시 시도해 주세요.";
  }
  return error?.message || "분석을 접수하지 못했습니다.";
}

// Public reference lookup does not expose precision profile readiness.
// oxlint-disable-next-line react/only-export-components
export function getReferenceAvailability(reference, accessible, precision) {
  if (!reference) return "";
  if (reference.processingStatus === "PROCESSING")
    return "기준 영상을 처리 중입니다. READY 상태가 된 후 다시 확인해 주세요.";
  if (reference.processingStatus === "FAILED")
    return "기준 영상 처리가 실패했습니다. 영상 관리 화면에서 오류를 확인해 주세요.";
  if (reference.processingStatus !== "READY")
    return "기준 영상의 처리 완료 상태를 확인해 주세요.";
  if (
    reference.hidden ||
    (reference.publicationStatus && reference.publicationStatus !== "PUBLISHED")
  )
    return "공개된 기준 영상만 분석에 사용할 수 있습니다.";
  if (accessible !== true)
    return "이 영상의 이용 권한이 없습니다. 로그인 상태와 구매 이용권을 확인해 주세요.";
  if (!reference.exerciseId)
    return precision
      ? "운동 분류가 아직 확정되지 않아 정밀 분석은 사용할 수 없습니다. 공통 AI 비교는 가능합니다."
      : "운동 분류 전 기준 영상입니다. 공통 AI 비교는 가능하며, 운동별 정밀 분석은 관리자 분류 후 사용할 수 있습니다.";
  if (precision && !["SQUAT", "PLANK"].includes(reference.exerciseId))
    return "정밀 스쿼트 분석은 SQUAT으로 분류된 기준 영상에서 사용할 수 있습니다.";
  if (precision && reference.exerciseId === "PLANK")
    return "PLANK 정밀 분석을 요청할 수 있습니다. 종합 점수 없이 관측 결과를 제공합니다.";
  return precision
    ? "정밀 분석을 요청할 수 있습니다. 기준 프로필 준비 여부는 분석 요청 시 서버에서 확인합니다."
    : "분석을 요청할 수 있습니다.";
}

// oxlint-disable-next-line react/only-export-components
export function getReferenceLoadError(error) {
  if (error?.status === 401)
    return "기준 영상을 조회하려면 로그인 상태를 확인해 주세요.";
  if (error?.status === 403) return "기준 영상을 조회할 권한이 없습니다.";
  if (error?.status === 404)
    return "기준 영상을 조회할 수 없습니다. 영상 관리 화면에서 존재 여부, 공개 및 처리 상태를 확인해 주세요.";
  return error?.message || "기준 영상을 불러오지 못했습니다.";
}

export function ComparisonModeSelection({
  reference,
  mode,
  processing,
  onChange,
}) {
  if (reference?.exerciseId === "SQUAT") return null;
  if (reference?.exerciseId !== "PLANK")
    return <span className={styles.modeTag}>공통 AI 비교</span>;
  return (
    <>
      <label htmlFor="compare-mode">분석 방식</label>
      <select
        id="compare-mode"
        value={mode}
        disabled={processing}
        onChange={onChange}
      >
        <option value="COMMON_COMPARISON">공통 AI 비교</option>
        <option value="PRECISION">PLANK 정밀 분석</option>
      </select>
      <p className={styles.hint}>
        {mode === "PRECISION"
          ? "지속성·정렬·안정성·회복을 관측합니다. 종합 점수는 제공하지 않습니다."
          : "기준 영상과의 자세 유사성을 종합 점수와 기존 점수형 피드백으로 확인합니다."}
      </p>
    </>
  );
}

export default function ComparePage() {
  const [params] = useSearchParams();
  const location = useLocation();
  const referenceId = params.get("referenceId");
  const navigate = useNavigate();
  const { member, loading: sessionLoading } = useAuth();
  const login = useLoginReturn();
  const [mode, setMode] = useState(
    params.get("mode") === "PRECISION" ? "PRECISION" : "COMMON_COMPARISON",
  );
  const [referenceState, setReferenceState] = useState({
    referenceId: null,
    loading: true,
    reference: null,
    access: false,
    error: "",
  });
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);
  const [run, setRun] = useState(() => {
    const analysisId = params.get("analysisId");
    return isLoginReturnId(referenceId) && isLoginReturnId(analysisId)
      ? { analysisId, status: "QUEUED" }
      : null;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const submitLock = useRef(false);
  const memberId = member?.memberId;
  const requestedVideoPath = location.state?.returnTo;
  const videoPath = getAnalysisVideoReturnPath(referenceId, requestedVideoPath);
  const videoState =
    videoPath.startsWith("/packages/") && isLoginReturnId(referenceId)
      ? { selectedVideoId: referenceId }
      : null;
  const compareReturn = referenceId
    ? "/compare?" + new URLSearchParams({ referenceId, mode }).toString()
    : "/compare";
  const analysisParams = new URLSearchParams(params);
  analysisParams.delete("returnTo");
  if (analysisParams.has("mode")) analysisParams.set("mode", mode);
  const analysisPath = analysisParams.toString()
    ? "/compare?" + analysisParams.toString()
    : "/compare";

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  function chooseFile(nextFile) {
    if (!nextFile) return;
    setNotice("");
    if (
      !acceptedExtensions.test(nextFile.name) ||
      nextFile.size === 0 ||
      nextFile.size > MAX_FILE_BYTES
    ) {
      setFile(null);
      setPreviewUrl("");
      setRun(null);
      setError("MP4·MOV·WebM 형식의 200MB 이하 영상을 선택해 주세요.");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setFile(nextFile);
    setPreviewUrl(URL.createObjectURL(nextFile));
    setRun(null);
    setError("");
  }

  function clearFile() {
    setNotice("");
    setFile(null);
    setPreviewUrl("");
    setRun(null);
    setError("");
    if (inputRef.current) inputRef.current.value = "";
  }

  useEffect(() => {
    const controller = new AbortController();
    if (!memberId || !referenceId) {
      return () => controller.abort();
    }
    Promise.all([
      referenceApi.get(referenceId, { signal: controller.signal }),
      commerceApi.accessVideo(referenceId),
    ])
      .then(([reference, access]) => {
        if (!controller.signal.aborted)
          setReferenceState({
            referenceId,
            loading: false,
            reference,
            access: access.accessible === true,
            error: "",
          });
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          if (e.status === 401) {
            login({ expired: true });
            return;
          }
          setReferenceState({
            referenceId,
            loading: false,
            reference: null,
            access: false,
            error: getReferenceLoadError(e),
          });
        }
      });
    return () => controller.abort();
  }, [referenceId, memberId, login]);

  useEffect(() => {
    if (!memberId || !run?.analysisId || isAnalysisTerminal(run.status)) return;
    const controller = new AbortController();
    let cancelled = false;
    const timer = { current: null };

    async function poll() {
      try {
        const next = await analysisApi.status(run.analysisId, {
          signal: controller.signal,
        });
        if (cancelled) return;
        if (String(next.analysisId) !== String(run.analysisId)) {
          throw new Error("분석 상태 식별자가 일치하지 않습니다.");
        }
        const outcome = await comparisonOutcome(run.analysisId, next, {
          signal: controller.signal,
        });
        if (cancelled) return;
        setRun((previous) =>
          previous?.analysisId === run.analysisId
            ? { ...previous, ...next }
            : previous,
        );
        if (outcome.path) {
          navigate(outcome.path);
          return;
        }
        if (isAnalysisTerminal(next.status)) {
          setError(outcome.error || "");
          setNotice(outcome.notice || "");
          return;
        }
        setError("");
      } catch (e) {
        if (cancelled || controller.signal.aborted) return;
        if (e.status === 401) {
          login({
            expired: true,
            from:
              compareReturn +
              "&analysisId=" +
              encodeURIComponent(run.analysisId),
          });
          return;
        }
        if (e.status === 403 || e.status === 404) {
          setRun(null);
          setError(e.message || "분석 상태를 조회할 수 없습니다.");
          return;
        }
        setError(
          "분석 상태 조회에 실패했습니다. 연결을 확인하고 다시 시도해 주세요. " +
            (e.message || ""),
        );
      }
      if (!cancelled) timer.current = setTimeout(poll, 2500);
    }

    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer.current);
      controller.abort();
    };
  }, [run?.analysisId, run?.status, navigate, memberId, compareReturn, login]);

  const {
    reference,
    loading: referenceLoading,
    precision,
    usable,
    api,
  } = getComparisonSetup(referenceState, referenceId, mode);
  const processing =
    busy || Boolean(run?.analysisId && !isAnalysisTerminal(run.status));

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    if (!usable || processing) return;
    const dropped = event.dataTransfer.files;
    if (dropped.length !== 1) {
      setError("비교할 영상 파일 하나만 선택해 주세요.");
      return;
    }
    chooseFile(dropped[0]);
  }

  async function submit(event) {
    event.preventDefault();
    if (!memberId || submitLock.current || processing || !usable || !file)
      return;
    if (
      !acceptedExtensions.test(file.name) ||
      file.size > MAX_FILE_BYTES ||
      file.size === 0
    ) {
      setError("MP4·MOV·WebM 파일(200MB 이하)을 선택해 주세요.");
      return;
    }
    await withSubmissionLock(submitLock, async () => {
      setBusy(true);
      setError("");
      setNotice("");
      setRun(null);
      try {
        const receipt = await api.submit({
          referenceId: reference.referenceId,
          video: file,
        });
        if (!receipt?.analysisId || !receipt.status)
          throw new Error("분석 접수 정보를 받지 못했습니다.");
        setRun(receipt);
        const outcome = await comparisonOutcome(receipt.analysisId, receipt);
        if (outcome.path) navigate(outcome.path);
        else {
          setError(outcome.error || "");
          setNotice(outcome.notice || "");
        }
      } catch (e) {
        if (e.status === 401) login({ expired: true, from: compareReturn });
        else setError(getComparisonError(e, precision));
      } finally {
        setBusy(false);
      }
    });
  }

  if (sessionLoading || !memberId) {
    return (
      <main className={"shell inner-page history " + styles.page}>
        <AnalysisBreadcrumb
          videoPath={videoPath}
          videoState={videoState}
          analysisPath={analysisPath}
        />
        <h1>{precision ? "운동 정밀 자세 분석" : "AI 동작 분석"}</h1>
        {sessionLoading ? (
          <p role="status">로그인 상태를 확인하고 있습니다.</p>
        ) : (
          <LoginRequiredNotice
            description="로그인하면 선택한 전문가 영상을 시청할 수 있습니다."
            returnPath={compareReturn}
          />
        )}
      </main>
    );
  }

  return (
    <main className={`shell inner-page ${styles.page}`}>
      <AnalysisBreadcrumb
        videoPath={videoPath}
        videoState={videoState}
        analysisPath={analysisPath}
      />
      <h1>
        {precision && reference?.exerciseId === "PLANK"
          ? "PLANK 정밀 자세 분석"
          : precision
            ? "스쿼트 AI 자세 분석"
            : "AI 동작 분석"}
      </h1>
      {precision && (
        <p className="lead">
          {reference?.exerciseId === "PLANK"
            ? "선택한 기준 영상과 함께 지속성·정렬·안정성·회복을 관측합니다. 종합 점수와 등급은 제공하지 않습니다."
            : "선택한 스쿼트 기준 영상과 비교해 반복 횟수, 자세 점수와 피드백을 분석합니다. 기준 프로필이 준비되지 않은 영상은 분석을 시작할 수 없습니다."}
        </p>
      )}
      <div className={styles.layout}>
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <span className={styles.stepNumber}>01</span>
            <div>
              <span className={styles.panelEyebrow}>REFERENCE VIDEO</span>
              <h2>기준 영상</h2>
            </div>
          </div>
          {referenceLoading && referenceId && (
            <p role="status">기준 영상을 불러오는 중입니다.</p>
          )}
          {(referenceState.error || !referenceId) && (
            <p role="alert" className={styles.error}>
              {referenceState.error || "기준 영상이 지정되지 않았습니다."}
            </p>
          )}
          {reference && (
            <>
              <div className={styles.referenceHeading}>
                <h3>
                  {reference.title?.replace(/^\[더미\]\s*/, "") || "기준 동작"}
                </h3>
                <span className={styles.exerciseTag}>
                  {reference.exerciseId || "운동 미분류"}
                </span>
              </div>
              {!usable && (
                <p role="alert" className={styles.availability}>
                  {getReferenceAvailability(
                    reference,
                    referenceState.access,
                    precision,
                  )}
                </p>
              )}
              {usable && !reference.exerciseId && (
                <p role="status" className={styles.classificationNote}>
                  운동 분류 전 영상입니다. 공통 AI 비교를 이용할 수 있습니다.
                </p>
              )}
              {usable && (
                <video
                  controls
                  playsInline
                  preload="metadata"
                  src={referenceApi.publicVideoUrl(reference.referenceId)}
                  className={styles.video}
                />
              )}
            </>
          )}
          {!reference && !referenceLoading && (
            <Link to="/library">라이브러리로 돌아가기</Link>
          )}
        </section>

        <form className={styles.panel} onSubmit={submit}>
          <div className={styles.panelHeading}>
            <span className={styles.stepNumber}>02</span>
            <div>
              <span className={styles.panelEyebrow}>YOUR VIDEO</span>
              <h2>내 운동 영상</h2>
            </div>
          </div>
          <ComparisonModeSelection
            reference={reference}
            mode={mode}
            processing={processing || referenceLoading}
            onChange={(event) => {
              setMode(event.target.value);
              setRun(null);
              setError("");
              setNotice("");
            }}
          />
          <input
            id="compare-user-video"
            ref={inputRef}
            className={styles.fileInput}
            type="file"
            accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
            disabled={!usable || processing}
            aria-label="비교할 운동 영상 선택"
            onChange={(event) => chooseFile(event.target.files?.[0] || null)}
          />
          {!file ? (
            <div
              className={styles.dropzone}
              data-dragging={dragging}
              data-disabled={!usable || processing}
              onDragEnter={(event) => {
                event.preventDefault();
                if (usable && !processing) setDragging(true);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={(event) => {
                event.preventDefault();
                if (!event.currentTarget.contains(event.relatedTarget))
                  setDragging(false);
              }}
              onDrop={handleDrop}
            >
              <div className={styles.uploadIcon} aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  width="27"
                  height="27"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 16V4m0 0-4 4m4-4 4 4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
                </svg>
              </div>
              <strong>운동 영상을 업로드하세요</strong>
              <span className={styles.dropzoneCaption}>
                파일을 끌어 놓거나 아래 버튼으로 선택할 수 있습니다.
              </span>
              <button
                type="button"
                className={styles.pickButton}
                disabled={!usable || processing}
                onClick={() => inputRef.current?.click()}
              >
                영상 선택
              </button>
              <div
                className={styles.formatBadges}
                aria-label="지원 형식 및 용량"
              >
                <span>MP4 · MOV · WebM · 최대 200MB</span>
              </div>
            </div>
          ) : (
            <div className={styles.selectedVideo}>
              <div className={styles.selectedHeader}>
                <span className={styles.selectedLabel}>선택한 영상</span>
                <button
                  type="button"
                  className={styles.removeButton}
                  onClick={clearFile}
                  disabled={processing}
                >
                  파일 제거
                </button>
              </div>
              {previewUrl && (
                <video
                  src={previewUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className={styles.userPreview}
                />
              )}
              <div className={styles.fileDetails}>
                <span className={styles.fileMark} aria-hidden="true">
                  VIDEO
                </span>
                <div>
                  <strong title={file.name}>{file.name}</strong>
                  <span>{(file.size / 1024 / 1024).toFixed(1)} MB</span>
                </div>
                <button
                  type="button"
                  className={styles.changeButton}
                  onClick={() => inputRef.current?.click()}
                  disabled={processing}
                >
                  파일 변경
                </button>
              </div>
            </div>
          )}
          <div className={styles.captureGuide}>
            <div className={styles.captureGuideTitle}>
              <span className={styles.guideSpark} aria-hidden="true">
                ✳
              </span>
              <strong>촬영 가이드</strong>
              <span>더 정확한 비교를 위해</span>
            </div>
            <div className={styles.guideItems}>
              <span>전신이 화면에 보이도록</span>
              <span>카메라를 고정해서</span>
              <span>기준 영상과 같은 방향으로</span>
            </div>
          </div>
          <button
            type="submit"
            className={styles.submit}
            disabled={!usable || !file || processing}
          >
            {busy
              ? "영상 업로드 중..."
              : processing
                ? "분석 진행 중..."
                : precision
                  ? "정밀 분석 시작"
                  : "비교 분석 시작"}
          </button>
          {run && (
            <p role="status" aria-live="polite" className={styles.status}>
              {analysisStatusLabels[run.status] || run.status}
            </p>
          )}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className={styles.status}>
              {notice}
            </p>
          )}
          <p className={styles.disclaimer}>
            AI 분석 결과는 운동 안전성이나 의학적 판단을 보증하지 않습니다.
          </p>
        </form>
      </div>
    </main>
  );
}
