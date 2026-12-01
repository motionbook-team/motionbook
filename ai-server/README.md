# MotionBook AI 분석 서버

공통 분석 서버는 FastAPI 기반이며 Spring Boot가 내부 요청을 보냅니다. 브라우저에서 AI 서버를 직접 호출하지 않습니다.

## PUSHUP·SQUAT

저장소 최상위에 `yolo26n-pose.pt` 모델 파일이 있어야 합니다.

```powershell
cd ai-server
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn server.app:app --host 127.0.0.1 --port 8000 --workers 1
```

- 상태 확인: `GET http://127.0.0.1:8000/internal/health`
- 분석 실행: `POST http://127.0.0.1:8000/internal/analyze`
- 요청·응답 형식: `../docs/PYTHON_EXECUTION_SPEC.md`

## 운동별 연결 상태

| 운동 코드 | 담당 | 상태 |
| --- | --- | --- |
| `PUSHUP` | 차지환 | 기존 공통 점수형 분석 API 연결 |
| `SQUAT` | 유현호 | 기존 공통 점수형 분석 API 유지 |
| `PLANK` | 유제훈 | 독립 관측형 분석 API 연결 |

PUSHUP·SQUAT은 기존 점수형 경로를 유지합니다. PLANK는 `server.plank_app:app`으로 별도 실행하며 `server/plank/engine/`의 고정 연구 원본을 호출합니다. PLANK는 `resultKind=OBSERVATION`, `score=null`을 사용하고 자세 점수로 환산하지 않습니다.

## PLANK 실행

프로젝트 루트에서 다음 환경을 설정하고 실행합니다.

```powershell
$env:MOTIONBOOK_PLANK_INTERNAL_KEY = "<Spring과 공유하는 내부 비밀>"
$env:MOTIONBOOK_PLANK_PROTOTYPE_DIR = (Resolve-Path '.\ai-server\server\plank\engine').Path
.\ai-server\run-plank-service.ps1
```

필요한 Python 패키지는 `ai-server/requirements-plank.txt`에 정의되어 있습니다. 기본 Python 경로는 `ai-server/.venv/Scripts/python.exe`이며 다른 검증된 환경을 사용할 때는 `MOTIONBOOK_PYTHON`에 실행 파일 경로를 지정합니다.

런처는 엔진 파일의 SHA-256 묶음이 다음 값과 일치하는지 확인하고 실행합니다.

`f274c30e83da1ccd825550b281df9b2b333189b67a5032af678e15ba6a844e2b`

서비스는 기본적으로 `127.0.0.1:8769`에서 실행됩니다. Spring과 동일한 `backend/uploads`를 입력 공유 및 결과 저장 루트로 사용합니다. 실행 제한은 사전 검사·해시·분석·렌더·결과 변환을 포함해 240초입니다. 실행 중인 ID는 슬롯 확인보다 먼저 중복 여부를 검사하며, 504는 재시도 불가 종결 결과입니다.

Windows에서는 Job Object, POSIX에서는 프로세스 그룹을 사용해 시간 초과 시 하위 프로세스까지 정리합니다. FastAPI가 원자적으로 발행한 `runs/<analysisId>/result.json`은 Spring 작업 상태 복구에 사용합니다. 회원 결과와 근거 파일은 소유권 및 저장된 해시를 확인하는 Spring API로만 제공합니다.

## 검증

```powershell
cd ai-server
.\.venv\Scripts\python.exe -B -m unittest server.test_internal_api -v
.\.venv\Scripts\python.exe -B -m unittest server.test_plank_adapter server.test_plank_process -v
```

실제 영상 E2E는 공유 업로드 루트에 등록된 사용자 영상과 기준 영상, 기존 모델 가중치 및 ffmpeg/ffprobe가 준비된 상태에서 별도로 확인합니다.

**기존 PUSHUP 점수는 기준 영상과 팔꿈치 각도·가동 범위·몸통 정렬의 유사도 평가**입니다. 의학적으로 검증된 올바른 자세 점수는 아닙니다. 기존 PUSHUP·SQUAT 분석 및 모델은 PLANK 연결 과정에서 변경하지 않습니다.
