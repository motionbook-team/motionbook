import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { analysisApi, precisionAnalysisApi } from "../services/analyses.js";
import {
  analysisStatusLabels,
  isAnalysisTerminal,
} from "../services/analysisStatuses.js";
import { isUsableCommonReference } from "../services/analysisReport.js";
import { referenceApi } from "../services/references.js";
import { commerceApi } from "../services/commerce.js";
import styles from "./ComparePage.module.css";

const MAX_FILE_BYTES = 200 * 1024 * 1024;
const acceptedExtensions = /\.(mp4|mov|webm)$/i;

// Exported for the precision eligibility contract test.
// oxlint-disable-next-line react/only-export-components
export function isUsablePrecisionReference(reference, accessible = undefined) {
  return (
    isUsableCommonReference(reference, accessible) &&
    reference.exerciseId === "SQUAT"
  );
}

export default function ComparePage() {
  const [params] = useSearchParams();
  const referenceId = params.get("referenceId");
  const navigate = useNavigate();
  const [mode, setMode] = useState(
    params.get("mode") === "PRECISION" ? "PRECISION" : "COMMON_COMPARISON",
  );
  const precision = mode === "PRECISION";
  const [referenceState, setReferenceState] = useState({
    loading: true,
    reference: null,
    access: false,
    error: "",
  });
  const [file, setFile] = useState(null);
  const [run, setRun] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitLock = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    if (!referenceId) {
      return () => controller.abort();
    }
    Promise.all([
      referenceApi.get(referenceId, { signal: controller.signal }),
      commerceApi.accessVideo(referenceId),
    ])
      .then(([reference, access]) => {
        if (!controller.signal.aborted)
          setReferenceState({
            loading: false,
            reference,
            access: access.accessible === true,
            error: "",
          });
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setReferenceState({
            loading: false,
            reference: null,
            access: false,
            error: e.message || "기준 영상을 불러오지 못했습니다.",
          });
        }
      });
    return () => controller.abort();
  }, [referenceId]);

  useEffect(() => {
    if (!run?.analysisId || isAnalysisTerminal(run.status)) return;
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
        setRun((previous) =>
          previous?.analysisId === run.analysisId
            ? { ...previous, ...next }
            : previous,
        );
        if (next.status === "COMPLETED") {
          navigate("/report?analysisId=" + encodeURIComponent(run.analysisId));
          return;
        }
        if (isAnalysisTerminal(next.status)) {
          setError(
            next.errorMessage ||
              (next.status === "NOT_COMPARABLE"
                ? "영상의 자세를 신뢰할 수 있게 비교하지 못했습니다. 촬영 방향과 전신 노출을 확인해 주세요."
                : "분석에 실패했습니다. 다시 시도해 주세요."),
          );
          return;
        }
        setError("");
      } catch (e) {
        if (cancelled || controller.signal.aborted) return;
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
  }, [run?.analysisId, run?.status, navigate]);

  const reference = referenceState.reference;
  const usable = precision
    ? isUsablePrecisionReference(reference, referenceState.access)
    : isUsableCommonReference(reference, referenceState.access);
  const processing =
    busy || Boolean(run?.analysisId && !isAnalysisTerminal(run.status));

  async function submit(event) {
    event.preventDefault();
    if (submitLock.current || processing || !usable || !file) return;
    if (
      !acceptedExtensions.test(file.name) ||
      file.size > MAX_FILE_BYTES ||
      file.size === 0
    ) {
      setError("MP4·MOV·WebM 파일(200MB 이하)을 선택해 주세요.");
      return;
    }
    submitLock.current = true;
    setBusy(true);
    setError("");
    setRun(null);
    try {
      const receipt = await (
        precision ? precisionAnalysisApi : analysisApi
      ).submit({
        referenceId: reference.referenceId,
        video: file,
      });
      if (!receipt?.analysisId || !receipt.status)
        throw new Error("분석 접수 정보를 받지 못했습니다.");
      setRun(receipt);
      if (
        isAnalysisTerminal(receipt.status) &&
        receipt.status !== "COMPLETED"
      ) {
        setError(
          receipt.errorMessage ||
            (receipt.status === "NOT_COMPARABLE"
              ? "영상의 자세를 신뢰할 수 있게 비교하지 못했습니다. 촬영 방향과 전신 노출을 확인해 주세요."
              : "분석을 접수하지 못했습니다. 다시 시도해 주세요."),
        );
      } else if (receipt.status === "COMPLETED") {
        navigate(
          "/report?analysisId=" + encodeURIComponent(receipt.analysisId),
        );
      }
    } catch (e) {
      setError(e.message || "분석을 접수하지 못했습니다.");
    } finally {
      submitLock.current = false;
      setBusy(false);
    }
  }

  return (
    <main className="shell inner-page">
      <div className="eyeline">LIBRARY / ANALYSIS</div>
      <h1>
        {precision ? "정밀 스쿼트 자세 분석" : "전문가 영상과 내 동작 비교"}
      </h1>
      <p className="lead">
        {precision
          ? "선택한 스쿼트 기준 영상과 비교해 반복 횟수, 자세 점수와 피드백을 분석합니다. 기준 프로필이 준비되지 않은 영상은 분석을 시작할 수 없습니다."
          : "선택한 전문가 영상을 기준으로 공통 AI 비교 엔진이 움직임의 유사도를 분석합니다."}
      </p>
      <div className={styles.layout}>
        <section className={styles.panel}>
          <h2>01 · 기준 영상</h2>
          {referenceState.loading && referenceId && (
            <p role="status">기준 영상을 불러오는 중입니다.</p>
          )}
          {(referenceState.error || !referenceId) && (
            <p role="alert" className={styles.error}>
              {referenceState.error || "기준 영상이 지정되지 않았습니다."}
            </p>
          )}
          {reference && (
            <>
              <h3>{reference.title}</h3>
              <p>운동: {reference.exerciseId || "미지정"}</p>
              {usable ? (
                <video
                  controls
                  playsInline
                  preload="metadata"
                  src={referenceApi.publicVideoUrl(reference.referenceId)}
                  className={styles.video}
                />
              ) : (
                <p role="alert">
                  현재 비교할 수 없는 영상입니다. 공개·분석 준비 완료 영상 중
                  이용 권한이 있는 영상만 이용할 수 있습니다.
                </p>
              )}
              <Link to={"/videos/" + encodeURIComponent(reference.referenceId)}>
                영상 상세 보기
              </Link>
            </>
          )}
          {!reference && !referenceState.loading && (
            <Link to="/library">라이브러리로 돌아가기</Link>
          )}
        </section>

        <form className={styles.panel} onSubmit={submit}>
          <h2>02 · 내 운동 영상</h2>
          <label htmlFor="compare-mode">분석 방식</label>
          <select
            id="compare-mode"
            value={mode}
            disabled={processing}
            onChange={(event) => {
              setMode(event.target.value);
              setRun(null);
              setError("");
            }}
          >
            <option value="COMMON_COMPARISON">공통 AI 비교</option>
            <option value="PRECISION">정밀 스쿼트 분석</option>
          </select>
          {precision &&
            reference &&
            !isUsablePrecisionReference(reference, referenceState.access) && (
              <p role="alert" className={styles.error}>
                정밀 분석은 공개·READY 스쿼트 기준 영상 중 이용 권한이 있는
                영상만 이용할 수 있습니다.
              </p>
            )}
          <label htmlFor="compare-user-video">비교할 영상을 선택하세요.</label>
          <input
            id="compare-user-video"
            type="file"
            accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
            disabled={!usable || processing}
            onChange={(event) => {
              setFile(event.target.files?.[0] || null);
              setError("");
            }}
          />
          {file && <p className={styles.fileName}>선택한 영상: {file.name}</p>}
          <p className={styles.hint}>
            MP4·MOV·WebM / 최대 200MB · 3분. 기준 영상과 비슷한 방향에서 촬영해
            주세요.
          </p>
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
                  ? "정밀 스쿼트 분석 시작"
                  : "공통 AI 비교 시작"}
          </button>
          {run && (
            <p role="status" aria-live="polite" className={styles.status}>
              {analysisStatusLabels[run.status] || run.status} · 분석 번호{" "}
              {run.analysisId}
            </p>
          )}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <p className={styles.hint}>
            분석이 완료되면 공용 운동 리포트로 이동합니다. 유사도는 자세의
            안전성을 보증하지 않습니다.
          </p>
        </form>
      </div>
    </main>
  );
}
