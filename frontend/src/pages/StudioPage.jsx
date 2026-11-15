import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useApp } from "../context/appContext.js";
import CameraCapture from "../components/camera/CameraCapture.jsx";
import ReferenceVideoThumbnail from "../components/videos/ReferenceVideoThumbnail.jsx";
import { analysisApi, studioDemoApi } from "../services/analyses.js";
import { analysisStatusLabels } from "../services/analysisStatuses.js";
import {
  isPrecisionSupported,
  validatePrecisionResult,
} from "../services/studioPrecision.js";

const processingStatuses = ["QUEUED", "EXTRACTING", "COMPARING"];

export default function StudioPage() {
  const navigate = useNavigate();
  const { data, id, I, file, videoUrl, chooseFile, item } = useApp();

  const [uploading, setUploading] = useState(false);
  const [resultLoading, setResultLoading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [uploadError, setUploadError] = useState("");
  const [references, setReferences] = useState([]);
  const [referencesLoading, setReferencesLoading] = useState(true);
  const [referenceError, setReferenceError] = useState("");
  const [inputMode, SetInputMode] = useState("upload");
  const activeRequest = useRef(0);
  const activeRun = useRef(null);
  const submissionLock = useRef(false);

  const supported = isPrecisionSupported(item.code);
  const selectedReference = references.find((x) => x.exerciseId === item.code);
  const running =
    uploading || processingStatuses.includes(uploadResult?.status);
  const analysisId = uploadResult?.analysisId;
  const analysisStatus = uploadResult?.status;

  function clearAnalysis() {
    activeRequest.current += 1;
    activeRun.current = null;
    setUploadResult(null);
    setUploadError("");
    setResultLoading(false);
  }

  // Studio demo references use motion/ and never the Library catalog.
  useEffect(() => {
    const abort = new AbortController();
    studioDemoApi
      .listReferences({ signal: abort.signal })
      .then((items) => {
        if (abort.signal.aborted) return;
        setReferences(Array.isArray(items) ? items : []);
        setReferencesLoading(false);
        setReferenceError("");
      })
      .catch((error) => {
        if (abort.signal.aborted) return;
        setReferences([]);
        setReferencesLoading(false);
        setReferenceError(
          error.message || "Studio demo video service is unavailable.",
        );
      });
    return () => abort.abort();
  }, []);

  const readResult = useCallback(
    async (run, token) => {
      setResultLoading(true);
      try {
        const result = await analysisApi.result(run.analysisId);
        if (token !== activeRequest.current) return;
        if (!validatePrecisionResult(result, run)) {
          throw new Error(
            "분석 결과의 운동 종류 또는 분석 번호가 일치하지 않습니다.",
          );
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
          setUploadError(
            "분석은 완료되었지만 결과를 확인하지 못했습니다. " +
              (error.message || "다시 조회해 주세요."),
          );
        }
      } finally {
        if (token === activeRequest.current) setResultLoading(false);
      }
    },
    [navigate],
  );

  // 기존 분석 상태 API를 재사용합니다. 중단/실패와 결과 조회 실패를 구별합니다.
  useEffect(() => {
    if (!analysisId || !processingStatuses.includes(analysisStatus)) return;
    const run = activeRun.current;
    if (!run || run.analysisId !== analysisId) return;
    const token = activeRequest.current;
    const control = { cancelled: false, inFlight: false };
    async function poll() {
      if (control.inFlight) return;
      control.inFlight = true;
      try {
        const status = await analysisApi.status(run.analysisId);
        if (control.cancelled || token !== activeRequest.current) return;
        setUploadResult((previous) =>
          previous?.analysisId === run.analysisId
            ? {
                ...previous,
                status: status.status,
                errorCode: status.errorCode,
                errorMessage: status.errorMessage,
              }
            : previous,
        );
        if (status.status === "COMPLETED") {
          await readResult(run, token);
        } else if (
          status.status === "FAILED" ||
          status.status === "NOT_COMPARABLE"
        ) {
          setUploadError("");
        }
      } catch (error) {
        if (!control.cancelled && token === activeRequest.current) {
          setUploadError(
            "분석 상태를 확인하지 못했습니다. 연결을 확인해 주세요. " +
              error.message,
          );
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
  }, [analysisId, analysisStatus, readResult]);

  async function submit() {
    if (submissionLock.current || running) return;
    if (!supported) {
      setUploadError("이 운동의 자세 분석기는 아직 준비되지 않았습니다.");
      return;
    }
    if (!selectedReference) {
      setUploadError("분석에 사용할 전문가 기준 영상을 먼저 선택해 주세요.");
      return;
    }
    if (!file?.size) {
      setUploadError("분석할 영상 파일을 선택해 주세요.");
      return;
    }

    const token = ++activeRequest.current;
    submissionLock.current = true;
    setUploading(true);
    setUploadError("");
    setUploadResult(null);
    try {
      const receipt = await studioDemoApi.submit({
        exerciseId: item.code,
        video: file,
      });
      if (token === activeRequest.current) {
        const run = {
          ...receipt,
          exerciseId: item.code,
        };
        activeRun.current = run;
        setUploadResult(run);
      }
    } catch (error) {
      if (token === activeRequest.current) setUploadError(error.message);
    } finally {
      submissionLock.current = false;
      if (token === activeRequest.current) setUploading(false);
    }
  }

  return (
    <main className="shell inner-page">
      <div className="eyeline">Movement studio</div>
      <h1>내 움직임 분석하기</h1>
      <p className="lead">
        기준 운동을 선택한 뒤 기존 영상을 올리거나 카메라로 바로 촬영하세요.
      </p>
      <div className="studio-grid">
        <div>
          <h2 className="step">
            <span>01</span> 운동 선택
          </h2>
          <div className="picks">
            {data.map((x) => (
              <button
                className={id === x.id ? "active" : ""}
                key={x.id}
                disabled={running}
                onClick={() => {
                  if (running) return;
                  clearAnalysis();
                  setReferenceError("");
                  I(x.id);
                }}
              >
                <ReferenceVideoThumbnail
                  key={x.code}
                  videoUrl={
                    references.some(
                      (reference) => reference.exerciseId === x.code,
                    )
                      ? studioDemoApi.videoUrl(x.code)
                      : undefined
                  }
                  alt={x.name + " 기준 영상 장면"}
                />
                {x.name}
              </button>
            ))}
          </div>
          {!supported && (
            <p className="fineprint" role="status">
              이 운동의 종목별 자세 분석기는 아직 준비 중입니다.
            </p>
          )}
          <h2 className="step">
            <span>02</span> 기준 영상
          </h2>
          {referencesLoading && (
            <p role="status" className="fineprint">
              기준 영상을 불러오는 중입니다.
            </p>
          )}
          {!referencesLoading && !selectedReference && !referenceError && (
            <p className="fineprint">
              이 운동에 연결된 시연용 기준 영상이 없습니다.
            </p>
          )}
          {selectedReference && (
            <div className="selected-video">
              <strong>{selectedReference.title}</strong>
              <video
                src={studioDemoApi.videoUrl(selectedReference.exerciseId)}
                controls
                playsInline
                preload="metadata"
              />
            </div>
          )}
          {referenceError && (
            <p className="fineprint" role="alert">
              {referenceError}
            </p>
          )}
          <h2 className="step">
            <span>03</span> 연습 영상 준비하기
          </h2>
          <div className="capture-tabs">
            <button
              type="button"
              className={inputMode === "upload" ? "active" : ""}
              disabled={running}
              onClick={() => SetInputMode("upload")}
            >
              영상 파일 선택
            </button>
            <button
              type="button"
              className={inputMode === "camera" ? "active" : ""}
              disabled={running}
              onClick={() => SetInputMode("camera")}
            >
              카메라로 직접 촬영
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
                    <span>선택한 영상으로 종목별 자세 분석을 실행합니다.</span>
                    <button
                      type="button"
                      disabled={running}
                      onClick={() => {
                        if (running) return;
                        chooseFile(null);
                        clearAnalysis();
                      }}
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
                    onChange={(e) => {
                      if (running) return;
                      chooseFile(e.target.files?.[0] || null);
                      clearAnalysis();
                    }}
                  />
                  <span className="upload-icon">↑</span>
                  <strong>녹화한 영상을 선택하세요</strong>
                  <small>동영상 파일을 선택해 분석 화면에 사용합니다.</small>
                  <span className="file-button">파일 선택</span>
                </label>
              )}
              <label className="native-camera-label">
                휴대폰 기본 카메라로 촬영
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  capture="environment"
                  disabled={running}
                  onChange={(e) => {
                    if (running) return;
                    chooseFile(e.target.files?.[0] || null);
                    clearAnalysis();
                  }}
                />
              </label>
            </>
          ) : (
            <CameraCapture
              onRecorded={(recorded) => {
                if (running) return;
                chooseFile(recorded);
                clearAnalysis();
                SetInputMode("upload");
              }}
            />
          )}
          <button
            className="button dark block"
            disabled={
              !file?.size || !supported || !selectedReference || running
            }
            onClick={submit}
          >
            {uploading
              ? "영상 전송 중..."
              : running
                ? "자세 분석 중..."
                : "자세 분석 시작"}{" "}
            <span>↗</span>
          </button>
          {uploadError && <p role="alert">{uploadError}</p>}
          {uploadResult?.analysisId && (
            <div className="selected-video" role="status">
              <strong>
                종목별 자세 분석:{" "}
                {analysisStatusLabels[uploadResult.status] ||
                  uploadResult.status}
              </strong>
              <p>분석 번호: {uploadResult.analysisId}</p>
              {uploadResult.status === "NOT_COMPARABLE" && (
                <p role="status">
                  {uploadResult.errorMessage ||
                    "비교할 수 없는 영상입니다. 다시 촬영해 주세요."}
                </p>
              )}
              {uploadResult.status === "FAILED" && (
                <p role="alert">
                  {uploadResult.errorMessage || "분석에 실패했습니다."}
                </p>
              )}
              {uploadResult.status === "COMPLETED" && resultLoading && (
                <p>분석 결과를 불러오고 있습니다.</p>
              )}
              {uploadResult.result && (
                <>
                  <h3>자세 분석 점수: {uploadResult.result.score}/100</h3>
                  {uploadResult.result.feedback.map((feedback, index) => (
                    <p key={index}>{feedback}</p>
                  ))}
                  {uploadResult.result.squatDetails && (
                    <p>스쿼트 종목별 세부 분석 결과가 저장되었습니다.</p>
                  )}
                </>
              )}
              {uploadResult.status === "COMPLETED" &&
                !uploadResult.result &&
                !resultLoading && (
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
            팀원들이 구현한 종목별 YOLO 자세 분석을 실제 영상으로 시연하는
            화면입니다.
          </p>
        </div>
        <aside className="tips">
          <img src={item.img} alt={item.name + " 운동"} />
          <div>
            <div className="eyeline">촬영 가이드</div>
            <h2>{item.name}</h2>
            <p>
              카메라를 {item.view}에 고정하고 전신이 보이도록 촬영해 주세요.
            </p>
            <ul>
              <li>한 명만 화면에 담기</li>
              <li>5~20초 내외로 촬영</li>
              <li>동작 영상과 같은 방향 유지</li>
              <li>몸을 가리는 장애물 없이 촬영</li>
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}
