import { useEffect, useRef, useState } from "react";
import { useApp } from "../context/appContext.js";
import { useNavigate } from "react-router";
import CameraCapture from "../components/camera/CameraCapture.jsx";
import { saveStudioEngineReport } from "../services/studioEngineReport.js";

const ENGINE = "/studio-engine";

export default function StudioPushupLabPage() {
  const navigate = useNavigate();
  const { data, file, videoUrl, chooseFile } = useApp();
  const item = data.find((exercise) => exercise.code === "PUSHUP");
  const [registered, setRegistered] = useState(null);
  const [statusError, setStatusError] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [inputMode, setInputMode] = useState("upload");
  const abortRef = useRef(null);
  const pushup = item?.code === "PUSHUP";
  const ready = pushup && registered?.ready === true;

  useEffect(() => {
    const controller = new AbortController();
    async function loadRegistration() {
      if (!pushup) return;
      try {
        const response = await fetch(ENGINE + "/model-status", {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("모델 상태를 확인할 수 없습니다.");
        const payload = await response.json();
        if (!controller.signal.aborted) {
          setRegistered(payload);
          if (!payload.ready)
            setStatusError(payload.error || "학습 모델이 등록되지 않았습니다.");
        }
      } catch (cause) {
        if (!controller.signal.aborted)
          setStatusError(cause.message || "모델 상태 확인 실패");
      }
    }
    void loadRegistration();
    return () => controller.abort();
  }, [pushup]);
  useEffect(() => () => abortRef.current?.abort(), []);

  function reset() {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setResult(null);
    setError("");
  }
  function selectVideo(video) {
    if (loading) return;
    reset();
    chooseFile(video);
  }
  async function analyze() {
    if (loading || !file?.size) return;
    if (!ready) {
      setError("푸시업 모델이 등록되지 않았습니다.");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch(ENGINE + "/analyze", {
        method: "POST",
        headers: { "Content-Type": file.type || "video/mp4" },
        body: file,
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.detail || "분석 요청 실패");
      if (!controller.signal.aborted) {
        const reportId = saveStudioEngineReport(payload, file.name);
        setResult(payload);
        navigate(
          "/studio/pushup-report?studioRun=" + encodeURIComponent(reportId),
        );
      }
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause.message || "영상 분석 실패");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return (
    <main className="shell inner-page">
      <div className="eyeline">MotionBook AI Studio</div>
      <h1>푸시업 자세 AI 연구 분석</h1>
      <p className="lead">
        푸시업 영상의 관절 움직임과 자세 오류 후보를 연구용 모델로 분석합니다.
      </p>
      <p className="warning">
        연구·실험용 기능입니다. 진단이나 정식 서비스의 운동 판정 결과로 사용하지
        않습니다.
      </p>
      <div className="studio-grid">
        <div>
          <h2 className="step">
            <span>01</span> 운동 선택
          </h2>
          <div className="picks">
            {item && (
              <button
                type="button"
                className="active"
                aria-pressed="true"
                disabled
              >
                <img src={item.img} alt="" />
                {item.name}
                <small>연구용 푸시업 분석</small>
              </button>
            )}
          </div>
          {pushup && (
            <p role="status" style={{ margin: "12px 0 20px", fontSize: 13 }}>
              {ready
                ? "푸시업 모델 등록 확인: YOLO26n + kinematic8 · 영상 단위 정상/교정 필요 판정"
                : statusError
                  ? "푸시업 모델 오류: " + statusError
                  : "푸시업 모델 등록 상태 확인 중…"}
            </p>
          )}

          <h2 className="step">
            <span>02</span> 운동 영상 준비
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
                    <video
                      src={videoUrl}
                      controls
                      playsInline
                      preload="metadata"
                    />
                  )}
                  <div className="selected-video-actions">
                    <span>
                      선택한 영상을 직접 YOLO 및 푸시업 판정 모델에 입력합니다.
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
                    onChange={(e) => selectVideo(e.target.files?.[0] || null)}
                  />
                  <span className="upload-icon">↑</span>
                  <strong>분석할 새로운 운동 영상을 선택하세요</strong>
                  <small>MP4 · MOV · WebM · 최대 60초 / 200MB</small>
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
            disabled={!ready || !file?.size || loading}
            onClick={() => void analyze()}
          >
            {loading
              ? "YOLO 관절 추출 및 푸시업 판정 중…"
              : "푸시업 AI 분석 시작"}
          </button>
          {error && <p role="alert">분석 오류: {error}</p>}
          {result && (
            <div className="selected-video" role="status">
              <strong>
                분석 결과:{" "}
                {result.predictedLabel === "UNSUPPORTED_VARIANT"
                  ? "일반 푸시업 판정 보류 · 무릎 지지 변형 동작 의심"
                  : result.predictedLabel === "ERROR"
                    ? "교정 필요 가능성"
                    : result.assessmentIncomplete
                      ? "\uC77C\uBD80 \uD56D\uBAA9 \uD310\uC815 \uBD88\uAC00"
                      : "정상 가능성"}
              </strong>
              <p>적용 모델: {result.modelName}</p>
              <p>관절 확보율: {Math.round(result.poseCoverage * 100)}%</p>
              <p>
                영상 전체를 분석하고, 확인 가능한 자세 오류는 구체적인 교정
                포인트로 안내합니다. 반복별 오류 발생 시점은 아직 구분하지
                않습니다.
              </p>
              <p>
                109개 영상으로 연구한 후보 모델입니다. 새로운 촬영자에 대한
                정확도는 검증 중입니다.
              </p>
            </div>
          )}
          <p className="fineprint">
            연구용 모델 시험 결과로, 확정적인 자세 진단이나 반복별 정확도는
            아닙니다.
          </p>
        </div>
        <aside className="tips">
          <img src={item.img} alt={item.name + " 운동"} />
          <div>
            <div className="eyeline">촬영 가이드</div>
            <h2>{item.name}</h2>
            <p>카메라를 측면에 고정하고 전신이 보이도록 촬영해 주세요.</p>
            <ul>
              <li>한 명만 화면에 나오게 촬영</li>
              <li>충분한 조명에서 촬영</li>
              <li>운동 전체 동작이 보이도록 촬영</li>
              <li>팔·다리 관절을 가리지 않도록 촬영</li>
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}
