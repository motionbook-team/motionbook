import { useState } from "react";
import { useApp } from "../context/appContext.js";
import CameraCapture from "../components/camera/CameraCapture.jsx";
import { formatPrice } from "../data/demoData.js";

/**
 * 사용자 영상 촬영·업로드(B 영역): 현재 로컬 파일 미리보기만 합니다. 분석 요청 API는 아직 연결 전입니다.
 * 이 페이지는 다른 팀원의 서비스 코드를 직접 수정하지 않고 API를 통해 연결하도록 분리했습니다.
 */
export default function StudioPage() {
  const {
    go,
    data,
    id,
    I,
    file,
    videoUrl,
    chooseFile,
    experts,
    expertId,
    E,
    item,
  } = useApp();
  // 촬영 입력 방식과 결과 미리보기 팝업은 이 페이지 안에서만 사용합니다.
  const [report, R] = useState(false);
  const [inputMode, SetInputMode] = useState("upload");
  // TODO(B): Spring Boot 연동 시 analysisApi.submit({ referenceId, video: file }) 호출.
  // TODO(C): 반환된 analysisId의 상태를 조회한 뒤 실제 결과 화면으로 이동합니다.
  return (
    <main className="shell inner-page">
      <div className="eyeline">Movement studio</div>
      <h1>내 움직임 분석하기</h1>
      <p className="lead">
        기준 운동을 선택한 뒤 기존 영상을 올리거나 카메라로 바로 촬영하세요.
      </p>
      <div className="studio-grid">
        <div>
          {/* 1. 어떤 운동을 분석할지 선택: 운동 ID는 결과/기준 영상과 공통으로 사용합니다. */}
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
                  R(false);
                }}
              >
                <img src={x.img} alt="" />
                {x.name}
              </button>
            ))}
          </div>
          <h2 className="step">
            <span>02</span> 전문가 기준 영상 선택
          </h2>
          {/* 2. 기준 영상 선택: 현재는 전문가 예시이며 실제 referenceId는 미연결입니다. */}
          <div className="expert-picks">
            {experts.map((x) => (
              <button
                key={x.id}
                className={expertId === x.id ? "active" : ""}
                onClick={() => E(x.id)}
              >
                <strong>{x.name}</strong>
                <small>
                  {x.field} · {formatPrice(x.price)} (판매 예시)
                </small>
              </button>
            ))}
          </div>
          <p className="fineprint">
            상품 구매·이용 권한 확인은 아직 구현되지 않았습니다.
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
                  onChange={(e) => chooseFile(e.target.files?.[0] || null)}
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
                  onChange={(e) => chooseFile(e.target.files?.[0] || null)}
                />
              </label>
            </>
          ) : (
            <CameraCapture
              onRecorded={(recorded) => {
                chooseFile(recorded);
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
                <span>이 영상으로 분석 화면을 미리볼 수 있습니다.</span>
                <button type="button" onClick={() => chooseFile(null)}>
                  영상 삭제
                </button>
              </div>
            </div>
          )}
          <button
            className="button dark block"
            disabled={!file}
            onClick={() => R(true)}
          >
            분석 화면 미리보기 <span>↗</span>
          </button>
          <p className="fineprint">
            실제 YOLO 분석 서버는 연결되지 않았습니다. 예시 결과 화면만 확인할
            수 있습니다.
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
              <li>기준 영상과 같은 방향 유지</li>
              <li>몸을 가리는 장애물 없이 촬영</li>
            </ul>
          </div>
        </aside>
      </div>
      {/* 실제 서버 호출이 아닌 리포트 시연용 확인창입니다. */}
      {report && (
        <div className="dialog-back">
          <div className="dialog">
            <button className="dialog-close" onClick={() => R(false)}>
              ×
            </button>
            <h2>영상이 선택되었습니다.</h2>
            <p>
              AI 분석 없이 예시 리포트를 확인합니다. 업로드 영상은 서버로
              전송되지 않습니다.
            </p>
            <button className="button dark" onClick={() => go("report")}>
              예시 리포트 보기 ↗
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
