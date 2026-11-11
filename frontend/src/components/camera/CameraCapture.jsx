import { useEffect, useRef, useState } from "react";
import "./CameraCapture.css";

// 시연용 녹화 제한. 서버에 제출하는 영상 길이 정책은 별도로 합의해야 합니다.
const MAX_SECONDS = 20;
// 브라우저마다 지원하는 비디오 포맷이 달라 녹화 시작 전에 확인합니다.
const pickMimeType = () => {
  if (!window.MediaRecorder) return "";
  const types = ["video/mp4", "video/webm;codecs=vp8", "video/webm"];
  return types.find((type) => MediaRecorder.isTypeSupported(type)) || "";
};

export default function CameraCapture({ onRecorded }) {
  const previewRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const elapsedRef = useRef(0);
  const timerRef = useRef(null);
  const mountedRef = useRef(false);
  const [status, setStatus] = useState("idle");
  const [facing, setFacing] = useState("environment");
  const [elapsed, setElapsed] = useState(0);
  const [message, setMessage] = useState("");

  // 카메라 트랙을 중지하지 않으면 카메라 사용 표시등이 계속 켜질 수 있습니다.
  const stopTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (previewRef.current) previewRef.current.srcObject = null;
  };

  const stopTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  const finishRecording = () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  };

  // 페이지를 벗어날 때 타이머·녹화기·카메라 스트림을 모두 정리합니다.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopTimer();
      if (recorderRef.current?.state === "recording")
        recorderRef.current.stop();
      stopTracks();
    };
  }, []);

  // HTTPS/localhost가 아닌 주소에서는 브라우저가 카메라 접근을 차단합니다.
  const openCamera = async (nextFacing = facing) => {
    setMessage("");
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setMessage(
        "카메라를 사용하려면 HTTPS 주소 또는 이 기기의 localhost에서 접속해야 합니다.",
      );
      return;
    }
    if (!window.MediaRecorder) {
      setMessage(
        "이 브라우저는 웹 녹화를 지원하지 않습니다. 아래 휴대폰 기본 카메라 또는 파일 선택을 이용해 주세요.",
      );
      return;
    }
    stopTracks();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: nextFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 24 },
        },
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      if (previewRef.current) {
        previewRef.current.srcObject = stream;
        await previewRef.current.play().catch(() => {});
      }
      setFacing(nextFacing);
      setStatus("ready");
    } catch (error) {
      if (!mountedRef.current) return;
      stopTracks();
      setStatus("idle");
      const messages = {
        NotAllowedError:
          "카메라 권한이 거부되었습니다. 브라우저에서 카메라 권한을 허용해 주세요.",
        NotFoundError:
          "사용 가능한 카메라가 없습니다. 카메라 연결을 확인해 주세요.",
        NotReadableError: "다른 앱에서 카메라를 사용 중일 수 있습니다.",
      };
      setMessage(
        messages[error.name] ||
          "카메라를 열지 못했습니다. 브라우저 권한과 기기 연결을 확인해 주세요.",
      );
    }
  };

  const switchCamera = async () => {
    if (status === "recording") return;
    await openCamera(facing === "environment" ? "user" : "environment");
  };

  // 녹화 중 생성된 Blob 조각은 서버가 아니라 현재 브라우저 메모리에만 쌓입니다.
  const beginRecording = () => {
    if (!streamRef.current || status !== "ready") return;
    try {
      const mime = pickMimeType();
      const recorder = new MediaRecorder(
        streamRef.current,
        mime ? { mimeType: mime } : undefined,
      );
      recorderRef.current = recorder;
      chunksRef.current = [];
      elapsedRef.current = 0;
      setElapsed(0);
      setMessage("");
      recorder.ondataavailable = (event) => {
        if (event.data?.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        stopTimer();
        if (mountedRef.current) {
          setStatus("ready");
          setMessage("녹화 중 오류가 발생했습니다. 다시 촬영해 주세요.");
        }
      };
      // 녹화 종료 시 Blob을 File로 만들어 StudioPage의 파일 업로드 흐름과 합칩니다.
      recorder.onstop = () => {
        stopTimer();
        if (!mountedRef.current) return;
        const type = recorder.mimeType || mime || "video/webm";
        const blob = new Blob(chunksRef.current, { type });
        if (!blob.size) {
          setMessage("촬영된 영상이 없습니다. 다시 시도해 주세요.");
          setStatus("ready");
          return;
        }
        const ext = type.includes("mp4") ? "mp4" : "webm";
        const file = new File(
          [blob],
          "motion-recording-" + Date.now() + "." + ext,
          { type },
        );
        onRecorded(file);
        stopTracks();
        setStatus("idle");
      };
      recorder.start(250);
      setStatus("recording");
      timerRef.current = setInterval(() => {
        elapsedRef.current += 1;
        setElapsed(elapsedRef.current);
        if (elapsedRef.current >= MAX_SECONDS) finishRecording();
      }, 1000);
    } catch {
      setMessage(
        "이 기기에서 녹화를 시작하지 못했습니다. 다른 브라우저 또는 기본 카메라를 이용해 주세요.",
      );
    }
  };

  const closeCamera = () => {
    if (status === "recording") finishRecording();
    else {
      stopTimer();
      stopTracks();
      setStatus("idle");
    }
  };

  return (
    <div className="camera-capture">
      <div className="camera-topline">
        <div>
          <strong>브라우저 카메라로 촬영</strong>
          <p>
            웹캠 또는 휴대폰 카메라를 연결해 최대 {MAX_SECONDS}초 녹화할 수
            있습니다.
          </p>
        </div>
        {status === "recording" && (
          <span className="camera-rec" aria-live="polite">
            녹화 중 {String(Math.floor(elapsed / 60)).padStart(2, "0")}:
            {String(elapsed % 60).padStart(2, "0")}
          </span>
        )}
      </div>
      <div className="camera-viewport">
        <video
          ref={previewRef}
          muted
          playsInline
          autoPlay
          aria-label="카메라 미리보기"
        />
        {status === "idle" && (
          <div className="camera-empty">
            <span>카메라를 켜고 화면에 전신이 들어오는지 확인하세요.</span>
          </div>
        )}
        {status !== "idle" && (
          <div className="camera-guide">
            <span>전신이 프레임 안에 들어오도록 조정해 주세요.</span>
          </div>
        )}
      </div>
      <div className="camera-actions">
        {status === "idle" && (
          <button
            type="button"
            className="camera-primary"
            onClick={() => openCamera()}
          >
            카메라 켜기
          </button>
        )}
        {status === "ready" && (
          <>
            <button
              type="button"
              className="camera-primary"
              onClick={beginRecording}
            >
              ● 녹화 시작
            </button>
            <button
              type="button"
              className="camera-secondary"
              onClick={switchCamera}
            >
              전면 / 후면 전환
            </button>
            <button
              type="button"
              className="camera-secondary"
              onClick={closeCamera}
            >
              카메라 끄기
            </button>
          </>
        )}
        {status === "recording" && (
          <button
            type="button"
            className="camera-primary recording"
            onClick={finishRecording}
          >
            ■ 녹화 종료 · 영상 사용
          </button>
        )}
      </div>
      {message && (
        <p className="camera-message" role="alert">
          {message}
        </p>
      )}
      <p className="camera-footnote">영상과 같은 각도에서 전신이 보이도록 촬영해 주세요.</p>
      <p className="camera-footnote">
        촬영을 마친 뒤 스튜디오에서 '영상 서버에 저장하기'를 누르면 실제로 업로드됩니다.
        스마트폰에서는 HTTPS 접속이 필요합니다.
      </p>
    </div>
  );
}
