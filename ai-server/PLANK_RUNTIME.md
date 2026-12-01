# 정밀 PLANK 내부 실행 및 인계

이 런타임은 MotionBook 저장소의 `ai-server/server/plank`에서 실행한다. 기존 `server.app`의 점수형 API와 별도로 관측형 결과를 제공한다. 모듈 자체에는 연구 폴더, 발표 영상, 모델 가중치 경로가 필요하지 않다.

## 실행

```powershell
cd ai-server
python -m pip install -r requirements-plank.txt
$env:MOTIONBOOK_PLANK_ENABLED = "1"
$env:MOTIONBOOK_AI_UPLOAD_ROOT = "<공유 업로드 루트>"
$env:MOTIONBOOK_PLANK_RUN_ROOT = "<분석기 전용 쓰기 루트>"
$env:MOTIONBOOK_POSE_MODEL = "<기존 프로젝트 포즈 가중치>"
$env:MOTIONBOOK_FFMPEG = "<ffmpeg 실행 파일>"
$env:MOTIONBOOK_FFPROBE = "<ffprobe 실행 파일>"
# MOTIONBOOK_PLANK_INTERNAL_KEY는 로컬 프로세스 또는 배포 비밀 설정으로 주입한다.
python -m uvicorn server.plank_app:app --host 127.0.0.1 --port 8769 --workers 1
```

기본 가중치는 기존 SQUAT과 같은 저장소 루트의 `yolo26n-pose.pt`다. 확인한 SHA-256은 `eb3bb8268828aeaf515cec23a4bfafd793944a86fe9af94ba7823609c14522a9`다. 가중치는 배포 환경에서 기존 설치본을 제공한다. 입력 640, 사람 클래스 0, confidence 0.25, IoU 0.7, CPU 4스레드, 연구 분석기의 지지·세트·기준 처리를 보존했다. NumPy/OpenCV/PyTorch는 기존 AI 환경을 사용하고 렌더를 위한 Matplotlib는 선택 런타임 요구사항에 포함한다. 영상과 가중치는 Git에 추가하지 않는다.

### 공동 등록을 사용할 때

팀원1의 공통 등록 변경에 아래 두 줄을 포함할 수 있다. `server.plank_app:app` 대신 기존 `server.app:app`를 쓰는 방법이다. 두 등록 방식을 함께 사용하지 않는다.

```python
from server.plank.api import attach_plank

attach_plank(app, upload_root=ROOT, busy=BUSY)
```

`MOTIONBOOK_PLANK_ENABLED=1`일 때만 등록된다. 등록 시 내부 키와 로컬 모델·ffprobe·ffmpeg가 없으면 시작에 실패하므로 배포 전 환경에 구성한다. `MOTIONBOOK_PLANK_RUN_ROOT`를 생략하면 업로드 루트 아래의 `plank-runtime`에 결과를 쓴다. 입력을 읽기 전용으로 마운트할 때는 쓰기 루트를 별도로 설정한다. 기존 `GET /internal/health`와 공통·기존 정밀·Studio 라우트는 같은 앱에 남는다.

## 서버 간 요청

`POST /internal/analyze/precision/plank/v1` · `X-Plank-Internal-Key` · JSON. Spring의 세션·구매·이용권 확인 이후, 분석 작업에서 보유한 ID와 `VideoFiles.find`가 반환하는 파일을 기준으로 키를 작성한다.

```json
{
  "schemaVersion": 1,
  "analysisId": "00000000-0000-4000-8000-000000000001",
  "exerciseId": "PLANK",
  "uploadId": "00000000-0000-4000-8000-000000000002",
  "userFile": {"storageKey": "submissions/precision/00000000-0000-4000-8000-000000000002.mp4"},
  "reference": {
    "referenceId": "00000000-0000-4000-8000-000000000003",
    "file": {"storageKey": "references/00000000-0000-4000-8000-000000000003.mp4"}
  },
  "render": false
}
```

기존 파일 경로를 각 서버의 공통 업로드 루트에서 상대화하고 `/`를 사용한다. 허용 키는 위 두 역할과 UUID에 일치하는 소문자 MP4/MOV/WebM이다. 선택 필드는 reference, 각 파일의 기존 `sizeBytes` 및 `sha256`, 연구용 `goalSeconds`다. 파일·형식·프로브를 확인하고 격리 입력 한도 200MiB·600초를 적용한다. 해시가 있으면 대조한다. 링크·junction 및 허용 디렉터리 이탈을 거부한다. 서버 소유 파일은 실행 중 교체·삭제할 수 없도록 관리한다. 개발용 격리 등록 모드와 공유 저장소 모드는 한 요청에 섞지 않는다.

Java와 FastAPI의 절대경로가 달라도 각 마운트가 같은 파일을 보여야 한다. API는 원본을 복사하거나 입력을 재인코딩하지 않는다. 공유 저장소는 읽기, 결과 디렉터리는 분석 쓰기와 서비스 읽기에 필요한 권한을 설정한다. 동일 서버는 루프백, 분리 컨테이너는 비공개 서비스 네트워크와 접근 규칙을 사용한다. 기존 Spring의 `MOTIONBOOK_AI_BASE_URL`을 그 내부 주소에 맞추고 브라우저나 운영 ingress에 내부 FastAPI를 게시하지 않는다. 현재 저장소 compose는 DB 제공이므로 컨테이너 간 서비스/마운트 환경은 별도 검증이 필요하다.

## 업무 상태와 파일 수명주기

| 상황 | 계약 |
| --- | --- |
| 검증된 지지 후보 | HTTP 200 `COMPLETED`, `resultKind:OBSERVATION`, `score:null`. 결과 스키마와 알고리즘 버전을 대조한다. |
| 사용자 관측 부족 | HTTP 200 `NOT_COMPARABLE`. `plankDetails.observationStatus`에서 이유를 확인한다. |
| 기준 영상 관측 부족 | 사용자 관측이 유효하면 완료를 유지하고, `referenceComparison`에서 해당 기준만 보류한다. 센서·촬영 조건의 동등성과 경험적 범위 타당성은 별도 근거다. |
| 확보 전 실행 슬롯 부족 | 503 `BUSY`, `retryable:true`. 이 사유만 같은 ID로 재시도한다. |
| 이미 확보된 ID | 실행 중·완료·실패 여부와 관계없이 409 `ANALYSIS_ID_ALREADY_USED`, `retryable:false`. |
| 실행 제한 초과 | HTTP 504 `FAILED` 종결, `retryable:false`, 실패 응답에 공개 아티팩트 없음. |
| 연결 종료·응답 유실 | 연결을 끊는다고 동기 worker 실행을 취소하지 않는다. 이미 확보된 ID는 재호출하지 않고, Spring 측 상태와 완료 기록을 대조한다. 이 어댑터는 이전 응답을 자동으로 재전송하지 않는다. |

ID 확보 직후 시작하는 240초 예산에는 영상 사전 검사, 파일 해시, 사용자·선택 기준 분석, CLI 복구 시도, 렌더, 변환 및 아티팩트 해시가 들어간다. 실행 전 슬롯 확인·키 검사는 별개다. Python이 수행하는 로컬 읽기와 최종 발행은 단계 경계에서 예산을 검사하며, OS 차단 I/O 자체를 강제 중단하지 않는다. 제한 초과 시 Linux 프로세스 그룹 또는 Windows Job Object를 정리하고 실패 결과를 남긴다. Spring의 기존 5초 연결·6분 읽기 제한은 정상 로컬 실행에서 분석 예산과 정리·응답 여유를 포함한다. 별도 프록시·스토리지 지연을 포함한 전체 작업 한도와 늦은 결과 처리는 worker에서 검증한다.

정상 결과는 `runs/<analysisId>/result.json`과 `analysis/`로 분리한다. 소비자는 최종 결과 발행을 확인한 뒤 `artifacts[].key`에 대응하는 허용 파일만 읽는다. 파일 시스템 절대경로와 내부 키는 응답에 노출하지 않는다. 분석 아티팩트에 대한 회원별 HTTP 조회는 Spring 담당이다. 점수형 결과 계약 및 V23은 별도 통합 범위다.

## Spring 공개 API 연동 계약

- 상태 조회: `GET /api/analyses/{analysisId}/status`. 공개 응답 필드는 `status`이며, AI 내부 응답의 `jobStatus`를 노출하지 않는다.
- 분석 기록: `GET /api/analyses?page=0&size=20`. `analysisId`, `exerciseId`, `analysisMode`, `status`, `createdAt`, `finishedAt`, `score`, `resultKind`를 사용한다.
- `reportAvailable`는 추가하지 않았다. 다음 조건을 프론트에서 계산한다: `status=COMPLETED`이며 `resultKind`가 null이 아닌 경우, 또는 `status=NOT_COMPARABLE`, `analysisMode=PRECISION`, `exerciseId=PLANK`, `resultKind=OBSERVATION`인 경우다. `NOT_COMPARABLE`은 해당 PLANK 관측 결과에만 소유자 조회를 허용한다.
- 결과 상세: `GET /api/analyses/{analysisId}/result`. PLANK 관측 결과는 `resultKind=OBSERVATION`, `score=null`, `plankDetails`, `artifacts`를 사용한다.
- 근거 파일: `GET /api/analyses/{analysisId}/artifacts/{artifactKey}`. 결과에 등록된 artifact key만 요청하며, Spring이 소유권·파일 크기·SHA-256를 확인한다.

## 소스 대응 및 테스트

| 연구 원본 | 편입 |
| --- | --- |
| `video_io.py`, `observations.py`, `research_logic.py` | `server/plank/engine/` 원본 바이트 보존. 포즈 추출, 추적, 기하/시간 특징 |
| `segmentation.py`, `posture.py`, `render.py`, `analyze_plank.py` | 같은 디렉터리에서 기존 CLI·세트·기준·사건·렌더를 사용 |
| 팀 인계의 `plank_result.py`, `plank_runner.py`, `app.py` | `result.py`, `runner.py + process.py`, `api.py + server/plank_app.py`. 결과 계약과 공유 저장소 재사용, ID·타임아웃 및 프로세스 종료 정리 |
| 연구 뷰어·전문가 관점·복수 시간 표현·합성 반복 비교 | 연구 산출물로 유지. 이 내부 런타임은 기존 세트·기준별 직접 관측과 근거 기반 요약을 제공한다. |

`python -B -m unittest -q server.test_plank_adapter`는 합성 레코드로 실행할 수 있다. `PLANK_ARCHIVE_ANALYSIS`를 주면 저장 분석 폴더를 사용한다. 공통 회귀는 기존 CI와 같이 `MOTIONBOOK_STUDIO_RESEARCH_LAB_ENABLED=1`에서 `python -B -m unittest discover -s . -p "test_*.py" -q`와 `python -B -m unittest discover -s squat -p "test_*.py" -q`를 실행한다. 별도 검증 스크립트는 실제 동작에 격리 영상 루트, 원래 연구 입력, 외부 ffmpeg 도구를 인자로 받는다.
