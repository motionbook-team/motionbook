import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import CameraCapture from "../components/camera/CameraCapture.jsx";
import { saveStudioEngineReport } from "../services/studioEngineReport.js";

const ENGINE = "/studio-engine";

const modelErrors = {
  PUSHUP_MODEL_NOT_REGISTERED_OR_INVALID:
    "kinematic8 학습 모델 파일이 없거나 형식이 올바르지 않습니다.",
  POSE_MODEL_WEIGHTS_MISSING: "YOLO26n 포즈 가중치 파일을 찾을 수 없습니다.",
};

async function requestModelStatus(signal) {
  const response = await fetch(ENGINE + "/model-status", { signal });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      payload.detail || "모델 상태 확인 실패 (" + response.status + ")",
    );
  }
  return payload;
}

export default function StudioPushupEnginePanel({ onBusyChange }) {
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [registered, setRegistered] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [inputMode, setInputMode] = useState("upload");
  const statusRequestRef = useRef(null);
  const analysisRequestRef = useRef(null);
  const ready = registered?.ready === true;

  useEffect(() => {
    const controller = new AbortController();
    statusRequestRef.current = controller;
    async function loadStatus() {
      try {
        const payload = await requestModelStatus(controller.signal);
        if (controller.signal.aborted) return;
        setRegistered(payload);
        setStatusError(
          payload.ready ? "" : payload.error || "모델이 준비되지 않았습니다.",
        );
      } catch (cause) {
        if (!controller.signal.aborted) {
          setRegistered(null);
          setStatusError(cause.message || "모델 상태를 확인하지 못했습니다.");
        }
      } finally {
        if (!controller.signal.aborted) setStatusLoading(false);
      }
    }
    void loadStatus();
    return () => {
      controller.abort();
      statusRequestRef.current = null;
      analysisRequestRef.current?.abort();
    };
  }, []);

  async function refreshModelStatus() {
    statusRequestRef.current?.abort();
    const controller = new AbortController();
    statusRequestRef.current = controller;
    setStatusLoading(true);
    setStatusError("");
    try {
      const payload = await requestModelStatus(controller.signal);
      if (controller.signal.aborted) return;
      setRegistered(payload);
      setStatusError(
        payload.ready ? "" : payload.error || "모델이 준비되지 않았습니다.",
      );
    } catch (cause) {
      if (!controller.signal.aborted) {
        setRegistered(null);
        setStatusError(cause.message || "모델 상태를 확인하지 못했습니다.");
      }
    } finally {
      if (!controller.signal.aborted) setStatusLoading(false);
    }
  }

  useEffect(
    () => () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    },
    [videoUrl],
  );

  function reset() {
    analysisRequestRef.current?.abort();
    analysisRequestRef.current = null;
    setLoading(false);
    setError("");
  }

  function selectVideo(video) {
    if (loading) return;
    reset();
    setFile(video);
    setVideoUrl(video ? URL.createObjectURL(video) : "");
  }

  async function analyze() {
    if (loading || !file?.size) return;
    if (!ready) {
      setError("YOLO26n + kinematic8 모델이 준비되지 않았습니다.");
      return;
    }
    const controller = new AbortController();
    analysisRequestRef.current = controller;
    setLoading(true);
    setError("");
    onBusyChange?.(true);
    try {
      const response = await fetch(ENGINE + "/analyze", {
        method: "POST",
        headers: { "Content-Type": file.type || "video/mp4" },
        body: file,
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(payload.detail || "푸시업 분석에 실패했습니다.");
      if (!controller.signal.aborted) {
        const reportId = saveStudioEngineReport(payload, file.name);
        navigate(
          "/studio/pushup-report?studioRun=" + encodeURIComponent(reportId),
        );
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause.message || "푸시업 분석에 실패했습니다.");
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        onBusyChange?.(false);
      }
    }
  }

  const displayedStatusError = modelErrors[statusError] || statusError;

  return (
    <>
      <h2 className="step">
        <span>02</span> 푸시업 분석 모델
      </h2>
      <div className="selected-video" role="status" aria-live="polite">
        {statusLoading ? (
          <>
            <strong>YOLO26n + kinematic8 모델 확인 중</strong>
            <p>연구용 분석 모델과 가중치 파일을 확인하고 있습니다.</p>
          </>
        ) : ready ? (
          <>
            <strong>푸시업 분석 모델 준비 완료</strong>
            <p>모델: {registered.modelName}</p>
            <p>버전: {registered.modelVersion}</p>
            <p>판정 단위: 운동 영상 전체</p>
            <p>학습 자료: 109개 영상</p>
          </>
        ) : (
          <>
            <strong>푸시업 분석 모델을 사용할 수 없습니다.</strong>
            <p>
              {displayedStatusError || "모델 준비 상태를 확인할 수 없습니다."}
            </p>
          </>
        )}
        {!statusLoading && !loading && (
          <button type="button" onClick={() => void refreshModelStatus(true)}>
            모델 상태 다시 확인
          </button>
        )}
      </div>
      <p className="warning">
        연구·실험용 모델입니다. 반복별 오류 진단이나 전문가 수준의 정확도를
        보장하지 않습니다.
      </p>

      <h2 className="step">
        <span>03</span> 푸시업 영상 준비
      </h2>
      <div className="capture-tabs">
        <button
          type="button"
          className={inputMode === "upload" ? "active" : ""}
          disabled={loading}
          onClick={() => setInputMode("upload")}
        >
          영상 파일 선택
        </button>
        <button
          type="button"
          className={inputMode === "camera" ? "active" : ""}
          disabled={loading}
          onClick={() => setInputMode("camera")}
        >
          카메라로 촬영
        </button>
      </div>
      {inputMode === "upload" ? (
        <>
          {file ? (
            <div className="selected-video studio-upload-preview">
              <strong>선택한 영상: {file.name}</strong>
              {videoUrl && (
                <video src={videoUrl} controls playsInline preload="metadata" />
              )}
              <div className="selected-video-actions">
                <span>
                  선택한 영상은 YOLO 포즈 추정과 푸시업 연구 모델로 분석합니다.
                </span>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => selectVideo(null)}
                >
                  영상 삭제
                </button>
              </div>
            </div>
          ) : (
            <label className="upload">
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                disabled={loading}
                onChange={(event) =>
                  selectVideo(event.target.files?.[0] || null)
                }
              />
              <span className="upload-icon">↑</span>
              <strong>분석할 푸시업 영상을 선택하세요</strong>
              <small>MP4 · MOV · WebM, 최대 60초 / 200MB</small>
              <span className="file-button">파일 선택</span>
            </label>
          )}
          <label className="native-camera-label">
            휴대폰 카메라로 촬영
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              capture="environment"
              disabled={loading}
              onChange={(event) => selectVideo(event.target.files?.[0] || null)}
            />
          </label>
        </>
      ) : (
        <CameraCapture
          onRecorded={(recorded) => {
            selectVideo(recorded);
            setInputMode("upload");
          }}
        />
      )}
      <button
        type="button"
        className="button dark block"
        disabled={!ready || !file?.size || statusLoading || loading}
        onClick={() => void analyze()}
      >
        {loading ? "YOLO 푸시업 분석 중..." : "푸시업 AI 분석 시작"}
      </button>
      {error && <p role="alert">분석 실패: {error}</p>}
      <p className="fineprint">
        결과는 영상 단위의 연구용 판정이며, 반복 횟수별 오류나 임상 진단을
        의미하지 않습니다.
      </p>
    </>
  );
}
