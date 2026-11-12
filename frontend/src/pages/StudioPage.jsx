import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useApp } from "../context/appContext.js";
import CameraCapture from "../components/camera/CameraCapture.jsx";
import { referenceApi } from "../services/references.js";
import { uploadApi } from "../services/uploads.js";

/**
 * 사용자 영상 촬영·업로드: 로컬 미리보기 및 실제 서버 파일 저장 기능입니다. AI 분석은 미연결입니다.
 * 이 페이지는 다른 팀원의 서비스 코드를 직접 수정하지 않고 API를 통해 연결하도록 분리했습니다.
 */
export default function StudioPage() {
  const [params] = useSearchParams();
  const selectedReferenceId = params.get("referenceId");
  const {
    data,
    id,
    I,
    file,
    videoUrl,
    chooseFile,
    item,
  } = useApp();
  // 촬영 입력 방식과 결과 미리보기 팝업은 이 페이지 안에서만 사용합니다.
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [uploadError, setUploadError] = useState("");
  const [references, setReferences] = useState([]);
  const selectedReference = references.find((x) => x.referenceId === selectedReferenceId);

  // 전문가 동작 영상은 실제 서버에서 조회합니다. AI 준비 완료된 것만 반환됩니다.
  useEffect(() => {
    referenceApi.list({ exerciseId: item.code }).then(setReferences).catch(() => setReferences([]));
  }, [item.code]);

  // AI 분석 결과가 아니라, 영상 파일이 서버에 안전하게 저장됐는지를 확인합니다.
  async function submit() {
    if (!file) return;
    setUploading(true);
    setUploadError("");
    setUploadResult(null);
    try {
      const result = await uploadApi.save(file, item.code);
      setUploadResult(result);
    } catch (error) {
      setUploadError(error.message);
    } finally {
      setUploading(false);
    }
  }
  const [inputMode, SetInputMode] = useState("upload");
  return (
    <main className="shell inner-page">
      <div className="eyeline">Movement studio</div>
      <h1>내 움직임 분석하기</h1>
      <p className="lead">
        기준 운동을 선택한 뒤 기존 영상을 올리거나 카메라로 바로 촬영하세요.
      </p>
      <div className="studio-grid">
        <div>
          {/* 1. 어떤 운동을 분석할지 선택: 운동 ID는 결과/동작 영상과 공통으로 사용합니다. */}
          <h2 className="step">
            <span>01</span> 운동 선택
          </h2>
          <div className="picks">
            {data.map((x) => (
              <button
                className={id === x.id ? "active" : ""}
                key={x.id}
                onClick={() => {
                  I(x.id);
                  setUploadResult(null);
                }}
              >
                <img src={x.img} alt="" />
                {x.name}
              </button>
            ))}
          </div>
          <h2 className="step">
            <span>02</span> 전문가 동작 영상 선택
          </h2>
          {/* 준비 완료된 동작 영상만 서버에서 내려옵니다. 준비 중인 영상은 사용하지 않습니다. */}
          {selectedReference && <p className="fineprint" role="status">선택한 전문가 영상: <strong>{selectedReference.title}</strong> · 이 영상이 분석 기준으로 전달될 예정입니다.</p>}
          <div className="expert-picks">
            {references.length === 0 ? (
              <p>현재 AI 준비가 완료된 동작 영상이 없습니다. 아래 영상 저장 기능은 이용할 수 있습니다.</p>
            ) : references.map((x) => (
              <div key={x.referenceId}>
                <strong>{x.title}</strong>
                <small> {x.priceKrw.toLocaleString("ko-KR")}원</small>
              </div>
            ))}
          </div>
          <p className="fineprint">
            동작 영상 구매·이용 권한 및 실제 AI 분석은 다른 담당 기능과 연결할 예정입니다.
          </p>
          <h2 className="step">
            <span>03</span> 연습 영상 준비하기
          </h2>
          {/* 3. 웹캠과 파일 선택은 동일한 chooseFile(File) 함수로 합쳐집니다. */}
          <div className="capture-tabs">
            <button
              type="button"
              className={inputMode === "upload" ? "active" : ""}
              onClick={() => SetInputMode("upload")}
            >
              영상 파일 선택
            </button>
            <button
              type="button"
              className={inputMode === "camera" ? "active" : ""}
              onClick={() => SetInputMode("camera")}
            >
              카메라로 직접 촬영
            </button>
          </div>
          {inputMode === "upload" ? (
            <>
              <label className="upload">
                <input
                  type="file"
                  accept="video/*"
                  onChange={(e) => { chooseFile(e.target.files?.[0] || null); setUploadResult(null); }}
                />
                <span className="upload-icon">↑</span>
                <strong>녹화한 영상을 선택하세요</strong>
                <small>동영상 파일을 선택해 분석 화면에 사용합니다.</small>
                <span className="file-button">파일 선택</span>
              </label>
              <label className="native-camera-label">
                휴대폰 기본 카메라로 촬영
                <input
                  type="file"
                  accept="video/*"
                  capture="environment"
                  onChange={(e) => { chooseFile(e.target.files?.[0] || null); setUploadResult(null); setUploadError(""); }}
                />
              </label>
            </>
          ) : (
            <CameraCapture
              onRecorded={(recorded) => {
                chooseFile(recorded);
                setUploadResult(null);
                SetInputMode("upload");
              }}
            />
          )}
          {/* File은 서버 업로드 전 브라우저에서만 재생됩니다. */}
          {file && (
            <div className="selected-video">
              <strong>선택한 영상: {file.name}</strong>
              {videoUrl && (
                <video src={videoUrl} controls playsInline preload="metadata" />
              )}
              <div className="selected-video-actions">
                <span>선택한 영상은 서버에 저장할 수 있습니다.</span>
                <button type="button" onClick={() => { chooseFile(null); setUploadResult(null); setUploadError(""); }}>
                  영상 삭제
                </button>
              </div>
            </div>
          )}
          <button
            className="button dark block"
            disabled={!file || uploading}
            onClick={submit}
          >
            {uploading ? "영상 전송 중..." : "영상 서버에 저장하기"} <span>↗</span>
          </button>
          {uploadError && <p role="alert">업로드 실패: {uploadError}</p>}
          {uploadResult && (
            <div className="selected-video" role="status">
              <strong>영상 저장 완료 · {uploadResult.exerciseId} · {Math.round(uploadResult.durationSeconds)}초</strong>
              <p>저장번호: {uploadResult.uploadId}</p>
              <p>서버에 저장된 영상을 다시 재생해 확인할 수 있습니다.</p>
              <video
                controls
                playsInline
                preload="metadata"
                src={uploadApi.previewUrl(uploadResult.uploadId, uploadResult.exerciseId)}
              />
              <p className="fineprint">AI 자세 분석과 점수 제공은 아직 연결되지 않았습니다.</p>
            </div>
          )}
          <p className="fineprint">영상 저장만 실제로 작동합니다. AI 분석 점수는 아직 제공되지 않습니다.</p>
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