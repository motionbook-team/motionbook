import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useApp } from "../context/appContext.js";
import CameraCapture from "../components/camera/CameraCapture.jsx";
import StudioPushupEnginePanel from "./StudioPushupEnginePanel.jsx";
import { analysisApi, studioModelApi } from "../services/analyses.js";
import {
  isStudioModelReady,
  validateStudioModelResult,
} from "../services/studioModel.js";

const processing = ["QUEUED", "EXTRACTING", "COMPARING"];
const statusNames = {
  QUEUED: "분석 대기 중",
  EXTRACTING: "YOLO 관절 추출 중",
  COMPARING: "XGBoost 자세 판정 중",
  COMPLETED: "분석 완료",
  FAILED: "분석 실패",
  NOT_COMPARABLE: "자세 판정 불가",
};

export default function StudioPage() {
  const navigate = useNavigate();
  const { data, id, I, file, videoUrl, chooseFile, item } = useApp();
  const [models, setModels] = useState([]);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelsError, setModelsError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [resultLoading, setResultLoading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [uploadError, setUploadError] = useState("");
  const [inputMode, setInputMode] = useState("upload");
  const [pushupEngineSelected, setPushupEngineSelected] = useState(false);
  const [pushupEngineBusy, setPushupEngineBusy] = useState(false);
  const activeRequest = useRef(0);
  const activeRun = useRef(null);
  const submissionLock = useRef(false);

  const selectedModel = models.find((model) => model.exerciseId === item.code);
  const supported = isStudioModelReady(selectedModel);
  const status = uploadResult?.status;
  const analysisId = uploadResult?.analysisId;
  const running = uploading || processing.includes(status);
  const pushupEngineActive =
    import.meta.env.DEV && pushupEngineSelected && item.code === "PUSHUP";

  const refreshModels = useCallback(async (signal) => {
    setModelsLoading(true);
    setModelsError("");
    try {
      const response = await studioModelApi.models({ signal });
      if (signal?.aborted) return;
      if (!Array.isArray(response))
        throw new Error("모델 상태 형식이 올바르지 않습니다.");
      setModels(response);
    } catch (error) {
      if (signal?.aborted) return;
      setModels([]);
      setModelsError(error.message || "모델 정보를 조회할 수 없습니다.");
    } finally {
      if (!signal?.aborted) setModelsLoading(false);
    }
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    studioModelApi
      .models({ signal: abort.signal })
      .then((response) => {
        if (abort.signal.aborted) return;
        if (!Array.isArray(response)) {
          setModelsError("모델 상태 형식이 올바르지 않습니다.");
          return;
        }
        setModels(response);
      })
      .catch((error) => {
        if (abort.signal.aborted) return;
        setModels([]);
        setModelsError(error.message || "모델 정보를 조회할 수 없습니다.");
      })
      .finally(() => {
        if (!abort.signal.aborted) setModelsLoading(false);
      });
    return () => abort.abort();
  }, []);

  function clearAnalysis() {
    activeRequest.current += 1;
    activeRun.current = null;
    setUploadResult(null);
    setUploadError("");
    setResultLoading(false);
  }

  const readResult = useCallback(
    async (run, token) => {
      setResultLoading(true);
      try {
        const result = await analysisApi.result(run.analysisId);
        if (token !== activeRequest.current) return;
        if (!validateStudioModelResult(result, run)) {
          throw new Error("자체 AI 분석 결과가 올바르지 않습니다.");
        }
        setUploadResult((previous) =>
          previous?.analysisId === run.analysisId
            ? { ...previous, status: "COMPLETED", result }
            : previous,
        );
        setUploadError("");
        navigate("/report?analysisId=" + encodeURIComponent(run.analysisId));
      } catch (error) {
        if (token === activeRequest.current) {
          setUploadError("분석 결과를 확인하지 못했습니다. " + error.message);
        }
      } finally {
        if (token === activeRequest.current) setResultLoading(false);
      }
    },
    [navigate],
  );

  useEffect(() => {
    if (!analysisId || !processing.includes(status)) return;
    const run = activeRun.current;
    if (!run || run.analysisId !== analysisId) return;
    const token = activeRequest.current;
    const control = { cancelled: false, inFlight: false };
    async function poll() {
      if (control.inFlight) return;
      control.inFlight = true;
      try {
        const next = await studioModelApi.status(run.analysisId);
        if (control.cancelled || token !== activeRequest.current) return;
        setUploadResult((previous) =>
          previous?.analysisId === run.analysisId
            ? {
                ...previous,
                status: next.status,
                errorCode: next.errorCode,
                errorMessage: next.errorMessage,
              }
            : previous,
        );
        if (next.status === "COMPLETED") await readResult(run, token);
      } catch (error) {
        if (!control.cancelled && token === activeRequest.current) {
          setUploadError("상태 조회에 실패했습니다. " + error.message);
        }
      } finally {
        control.inFlight = false;
      }
    }
    void poll();
    const timer = setInterval(poll, 2500);
    return () => {
      control.cancelled = true;
      clearInterval(timer);
    };
  }, [analysisId, status, readResult]);

  async function submit() {
    if (submissionLock.current || running) return;
    if (!supported) {
      setUploadError("검증된 XGBoost 모델이 아직 등록되지 않았습니다.");
      return;
    }
    if (!file?.size) {
      setUploadError("분석할 운동 영상을 선택해 주세요.");
      return;
    }
    const token = ++activeRequest.current;
    submissionLock.current = true;
    setUploading(true);
    setUploadError("");
    setUploadResult(null);
    try {
      const receipt = await studioModelApi.submit({
        exerciseId: item.code,
        video: file,
      });
      if (token !== activeRequest.current) return;
      const run = { ...receipt, exerciseId: item.code };
      activeRun.current = run;
      setUploadResult(run);
    } catch (error) {
      if (token === activeRequest.current) setUploadError(error.message);
    } finally {
      submissionLock.current = false;
      if (token === activeRequest.current) setUploading(false);
    }
  }

  function selectVideo(video) {
    if (running) return;
    chooseFile(video);
    clearAnalysis();
  }

  return (
    <main className="shell inner-page">
      <div className="eyeline">MotionBook AI Studio · Future technology</div>
      <h1>자체 학습 AI 자세 분석</h1>
      <p className="lead">
        {pushupEngineActive
          ? "YOLO26n 자세 추정과 kinematic8 학습 모델을 결합한 푸시업 연구 분석입니다."
          : "전문가 기준 영상 없이, 정상·오류 동작을 학습한 XGBoost 모델로 자세를 판별하는 미래 기술 시연입니다."}
      </p>
      <div className="studio-grid">
        <div>
          <h2 className="step">
            <span>01</span> 운동 선택
          </h2>
          <div className="picks">
            {data.map((exercise) => {
              const model = models.find((m) => m.exerciseId === exercise.code);
              return (
                <button
                  type="button"
                  className={id === exercise.id ? "active" : ""}
                  key={exercise.id}
                  disabled={running || pushupEngineBusy}
                  aria-pressed={id === exercise.id}
                  onClick={() => {
                    if (!running && !pushupEngineBusy) {
                      clearAnalysis();
                      chooseFile(null);
                      I(exercise.id);
                      setPushupEngineSelected(
                        import.meta.env.DEV && exercise.code === "PUSHUP",
                      );
                    }
                  }}
                >
                  <img src={exercise.img} alt="" />
                  {exercise.name}
                  <small>
                    {exercise.code === "PUSHUP" && import.meta.env.DEV
                      ? pushupEngineActive
                        ? "YOLO26n + kinematic8 선택됨"
                        : "선택 시 연구 모델 불러오기"
                      : isStudioModelReady(model)
                        ? "모델 준비 완료"
                        : "준비 중"}
                  </small>
                </button>
              );
            })}
          </div>

          {pushupEngineActive ? (
            <StudioPushupEnginePanel onBusyChange={setPushupEngineBusy} />
          ) : (
            <>
              <h2 className="step">
                <span>02</span> XGBoost 모델 상태
              </h2>
              <div className="selected-video" role="status">
                {modelsLoading ? (
                  <p>학습 모델을 확인하고 있습니다.</p>
                ) : modelsError ? (
                  <p>모델 상태를 불러오지 못했습니다. {modelsError}</p>
                ) : supported ? (
                  <>
                    <strong>{item.name} · 학습 모델 준비 완료</strong>
                    <p>모델 버전: {selectedModel.modelVersion}</p>
                    <p>
                      촬영 방향:{" "}
                      {selectedModel.cameraView === "FRONT" ? "정면" : "측면"}
                    </p>
                  </>
                ) : (
                  <>
                    <strong>{item.name} 모델 준비 중</strong>
                    <p>
                      학습과 검증을 완료한 모델이 등록되면 실제 분석이
                      활성화됩니다.
                    </p>
                  </>
                )}
                {!modelsLoading && !running && (
                  <button type="button" onClick={() => void refreshModels()}>
                    모델 상태 새로고침
                  </button>
                )}
              </div>

              <h2 className="step">
                <span>03</span> 운동 영상 준비
              </h2>
              <div className="capture-tabs">
                <button
                  type="button"
                  className={inputMode === "upload" ? "active" : ""}
                  disabled={running}
                  onClick={() => setInputMode("upload")}
                >
                  영상 파일 선택
                </button>
                <button
                  type="button"
                  className={inputMode === "camera" ? "active" : ""}
                  disabled={running}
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
                        <video
                          src={videoUrl}
                          controls
                          playsInline
                          preload="metadata"
                        />
                      )}
                      <div className="selected-video-actions">
                        <span>
                          전문가 기준 영상 없이 자체 학습 모델로 분석합니다.
                        </span>
                        <button
                          type="button"
                          disabled={running}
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
                        disabled={running}
                        onChange={(e) =>
                          selectVideo(e.target.files?.[0] || null)
                        }
                      />
                      <span className="upload-icon">↑</span>
                      <strong>분석할 운동 영상을 선택하세요</strong>
                      <small>MP4 · MOV · WebM, 최대 200MB</small>
                      <span className="file-button">파일 선택</span>
                    </label>
                  )}
                  <label className="native-camera-label">
                    휴대폰 카메라로 촬영
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime"
                      capture="environment"
                      disabled={running}
                      onChange={(e) => selectVideo(e.target.files?.[0] || null)}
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
                disabled={!file?.size || !supported || modelsLoading || running}
                onClick={() => void submit()}
              >
                {uploading
                  ? "영상 전송 중..."
                  : running
                    ? "XGBoost 분석 중..."
                    : "자체 AI 자세 분석 시작"}
              </button>
              {uploadError && <p role="alert">{uploadError}</p>}
              {analysisId && (
                <div className="selected-video" role="status">
                  <strong>{statusNames[status] || status}</strong>
                  <p>분석 번호: {analysisId}</p>
                  {["FAILED", "NOT_COMPARABLE"].includes(status) && (
                    <p>
                      {uploadResult.errorMessage ||
                        "분석을 완료하지 못했습니다."}
                    </p>
                  )}
                  {status === "COMPLETED" && resultLoading && (
                    <p>결과를 불러오는 중입니다.</p>
                  )}
                  {status === "COMPLETED" &&
                    !resultLoading &&
                    !uploadResult.result && (
                      <button
                        type="button"
                        onClick={() =>
                          void readResult(uploadResult, activeRequest.current)
                        }
                      >
                        결과 다시 확인
                      </button>
                    )}
                </div>
              )}
              <p className="fineprint">
                이 페이지는 자체 학습 AI의 미래 기술 시연으로, 기존 전문가 영상
                비교 서비스와 독립적으로 운영됩니다.
              </p>
            </>
          )}
        </div>
        <aside className="tips">
          <img src={item.img} alt={item.name + " 운동"} />
          <div>
            <div className="eyeline">촬영 가이드</div>
            <h2>{item.name}</h2>
            <p>
              카메라를{" "}
              {pushupEngineActive
                ? "측면"
                : selectedModel?.cameraView === "FRONT"
                  ? "정면"
                  : "측면"}
              에 고정하고 전신이 보이게 촬영해 주세요.
            </p>
            <ul>
              <li>한 명만 화면에 나오게 촬영</li>
              <li>5~20초 정도 충분한 조명에서 촬영</li>
              <li>모델이 학습한 촬영 방향 유지</li>
              <li>팔·다리 관절을 가리지 않도록 촬영</li>
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}
