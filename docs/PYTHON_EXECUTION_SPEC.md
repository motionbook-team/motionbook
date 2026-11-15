> **2026-11-13 변경:** 이 문서의 운동별 분석(v1) 구성은 이제 **동작 분석 탭 전용 정밀 분석**에 적용합니다. 전문가 영상 서비스의 신규 공통 비교(v2)는 [공통 비교 개편 명세](./COMMON_COMPARISON_V2.md)를 우선 확인해 주세요.
>
> **문서 구분:** 아래의 '연결 미구현' 등은 2026-11-11 작성 당시 현황입니다. 이후 공통 분석 구현·통합 테스트 기록은 `COMMON_COMPARISON_V2.md`에 있습니다.

# MotionBook — Spring Boot ↔ Python 분석기 실행 명세

> 상태: **Python FastAPI 공통 서버와 푸쉬업 분석기 구현 완료 · Spring Boot 연결/결과 저장은 미구현** · 작성일: 2026-11-11
>
> 범위: **서버 사이의 실행 및 전달 규격**. 팀 합의 문서 [API_SPEC.md](./API_SPEC.md)의 사용자 공개 API·담당 경계·공통 100점 점수 원칙을 변경하지 않는다.
> 이 문서는 목표 구조와 구현 현황을 함께 기록한다. Python 서버의 내부 호출은 검증했으며, Spring Boot 비동기 접수 및 유현호의 결과 저장 기능 연결은 앞으로 구현해야 한다.

## 1. 핵심 결정

1. **Spring Boot(기존 8081)가 유일한 공개 API와 분석 작업 상태를 관리**한다.
2. **Python 분석 서버는 FastAPI + Uvicorn, 로컬 `127.0.0.1:8000`에서 1개 프로세스**로 실행한다. 브라우저와 프론트엔드는 Python 서버를 직접 호출하지 않는다.
3. 기존 외부 `POST /api/analyses`는 **분석 접수만 하고 `analysisId`와 `QUEUED`를 즉시 반환**한다. Spring Boot 내부 작업자가 Python 분석 서버에 요청하는 것은 비동기로 처리한다.
4. Python 서버의 내부 `POST /internal/analyze`는 **한 분석에 대해 호출이 끝날 때 최종 결과 또는 명시적 오류를 반환하는 동기 호출**이다. 따라서 Java 작업자는 대기하지만 사용자 HTTP 요청은 대기하지 않는다.
5. **종목별 구현은 독립적**이다. `PUSHUP`, `SQUAT`, `PLANK`별 어댑터가 팀원의 분석 알고리즘을 호출한다. 공통 실행 서버가 점수 공식을 만들거나 바꾸지 않는다.
6. 영상은 Spring Boot가 검증·저장한다. **같은 개발 PC의 로컬 파일 경로를 내부 서버에 전달**하여 이중 영상 업로드를 피한다. 다른 PC·컨테이너로 분리할 때는 공통 저장소/공유 볼륨으로 변경해야 한다.
7. **유현호 담당 기능이 최종 결과를 저장**하고, 저장에 성공한 후에만 `COMPLETED`로 전환한다. Python 서버는 PostgreSQL에 직접 쓰지 않는다.
8. 초기에는 분석 작업 **동시 실행 1건**으로 제한한다. GPU/메모리 사용량을 확인한 뒤 조정한다.

### 사용자 요청부터 결과 조회까지

```text
사용자 → POST /api/analyses (영상 + referenceId)
  └ Spring Boot: 로그인/이용권 확인 → 파일 형식·용량·길이 검증
               → 기준 영상 READY / 운동 코드 확인
               → 파일 보관 + analysisId(UUID) 작업 기록
               → 202 Accepted: { "analysisId": "...", "status": "QUEUED" }
  └ Spring Boot 백그라운드 작업자: QUEUED → EXTRACTING
               → POST http://127.0.0.1:8000/internal/analyze (내부 JSON)
  └ Python: exerciseId에 맞는 종목 분석기 실행
               → { analysisId, exerciseId, score, feedback } 반환
  └ Spring Boot: 결과 검증 → 유현호 결과 저장 기능 호출 → COMPLETED
                              또는 실패 사유 기록 → FAILED
사용자 → GET /api/analyses/{analysisId}/status
       → GET /api/analyses/{analysisId}/result (COMPLETED일 때)
```

## 2. 공개 API와 담당 경계 — 기존 합의 유지

| 업무 | 담당 | 규칙 |
| --- | --- | --- |
| 회원·전문가 로그인/권한 | 유제훈 | 로그인 사용자 UUID / 실제 전문가 UUID 제공 |
| 영상 업로드, `referenceId`, `analysisId` 발급, 분석 실행·상태 | 차지환 | `/api/analyses` 및 Spring Boot ↔ Python 연결 |
| 푸쉬업 평가 | 차지환 | 종목별 점수 공식과 피드백 |
| 스쿼트 평가 | 유현호 | 종목별 점수 공식과 피드백 |
| 플랭크 평가 | 유제훈 | 종목별 점수 공식과 피드백 |
| 공통 결과 저장·조회 | 유현호 | `/api/analyses/{analysisId}/result`, 기록·피드백 |

- 외부 경로, 요청 형식(`multipart/form-data`), 식별자, 상태값, 응답 원칙은 **API_SPEC.md가 우선**한다.
- 이 문서의 `/internal/*` 경로는 **백엔드 ↔ Python 간 내부 전용 신규 계약**이며 프론트엔드 공용 API가 아니다.
- 구매·이용 권한은 **Spring Boot에서 유현호 측 권한 기능으로 확인**해야 한다. 현재 권한 API가 미완성이면 실서비스에서 검사를 생략하지 않는다.

## 3. Python 분석 서버 내부 계약 v1

### `GET /internal/health`

- 성공: HTTP 200 `{ "status": "ok", "schemaVersion": 1 }`.
- 프로세스 생존 확인이며, 종목별 모델·가중치·영상 분석 성공을 보장하지 않는다. 필요하면 별도의 준비 상태 검사를 추가한다.

### `POST /internal/analyze` — 요청

- `Content-Type: application/json`, 파일 자체는 보내지 않는다.
- 아래 경로는 **Spring Boot가 서버 측에서 생성한 절대 경로만** 사용한다. 브라우저가 경로를 입력하게 해서는 안 된다.
- `referenceProfilePath`와 `options`는 종목별 실제 구현에 필요한 경우에만 사용한다. 기존 스쿼트 파이프라인은 프로필과 촬영 방향이 필요하므로 통합 전 별도 준비가 필수다.

```json
{
  "schemaVersion": 1,
  "analysisId": "b9f89a59-3ef4-4c98-8a7f-44de0e795c4e",
  "exerciseId": "SQUAT",
  "referenceId": "9b17bd2c-134a-488b-87ef-7e8b41065723",
  "userVideoPath": "D:/academy/motionbook/backend/uploads/users/<서버가-발급한-파일명>.mp4",
  "referenceVideoPath": "D:/academy/motionbook/backend/uploads/references/<서버가-발급한-파일명>.mp4",
  "referencePosePath": "D:/academy/motionbook/backend/uploads/poses/<referenceId>.json",
  "referenceProfilePath": null,
  "workDir": "D:/academy/motionbook/backend/uploads/analysis-runs/<analysisId>",
  "options": {}
}
```

| 항목 | 규칙 |
| --- | --- |
| `schemaVersion` | 정수 `1`, 다른 버전은 거부 |
| `analysisId`, `referenceId` | 각각 UUID 문자열; 일치 여부 서버 검증 |
| `exerciseId` | 대문자 `PUSHUP` / `SQUAT` / `PLANK` 중 하나 |
| `userVideoPath` | 검증된 사용자 영상의 실제 파일 경로, 필수 |
| `referenceVideoPath` | `referenceId`가 가리키는 READY 기준 영상의 실제 경로, 필수 |
| `referencePosePath` | 기존 기준 영상 추출물 경로, 있으면 제공 |
| `referenceProfilePath` | 비교용 종목별 프로필 경로, 준비된 경우 제공; 스쿼트는 현재 별도 프로필 생성 필요 |
| `workDir` | `analysisId`당 고유 작업 디렉터리, 실행 시 새로 생성 |
| `options` | 종목별 추가 입력. 임의 사용자 입력이 아니라 검증된 메타데이터에서만 생성 |

### 정상 응답

HTTP 200, `application/json`. 공통 결과는 **종목에 관계없이 동일**하다.

```json
{
  "schemaVersion": 1,
  "analysisId": "b9f89a59-3ef4-4c98-8a7f-44de0e795c4e",
  "exerciseId": "SQUAT",
  "score": 85,
  "feedback": [
    "무릎과 발끝의 방향을 맞춰 주세요.",
    "내려가는 동안 허리 각도를 안정적으로 유지해 주세요."
  ]
}
```

- `score`: **유한한 숫자 0~100**. 실제 알고리즘 산출값을 사용하며 임의 점수·기본 0점 생성 금지. 필요하다면 화면에서 반올림한다.
- `feedback`: 문자열 배열. 빈 값이나 분석과 관계없는 임시 피드백을 성공값으로 반환하지 않는다.
- `analysisId`, `exerciseId`: 요청과 정확히 일치해야 한다.
- 내부 산출물(JSONL, 영상 오버레이, 프레임·관절 좌표)은 `workDir` 아래에 저장할 수 있으나 **공통 점수 응답에는 포함하지 않는다**.
- 정상적으로 계산할 수 없는 분석은 **HTTP 200/임의 점수 대신 오류**로 반환한다. 스쿼트 분석의 `status: withheld`도 이 경우에 해당한다.

### 오류 응답

```json
{
  "code": "POSE_NOT_DETECTED",
  "message": "사람의 자세를 충분히 확인할 수 없습니다.",
  "retryable": false
}
```

| HTTP | 코드 예 | 처리 |
| --- | --- | --- |
| 400/422 | `INVALID_INPUT`, `POSE_NOT_DETECTED`, `NOT_COMPARABLE` | 입력·영상·비교 불가: 자동 재시도 없이 `FAILED` |
| 404 | `FILE_NOT_FOUND` | 서버 파일 경로 불일치: `FAILED`, 운영 로그 확인 |
| 503 | `MODEL_UNAVAILABLE` | 환경/모델 준비 실패: 제한적 재시도 대상 |
| 500 | `ANALYSIS_ERROR` | 내부 실행 오류: 원인 기록, 조건부 재시도 |

- Spring Boot는 내부 상세 오류·파일 경로·추적 로그를 일반 사용자에게 노출하지 않는다.
- Python에서 200을 보내도 스키마·점수 범위·분석 ID가 틀리면 **실패** 처리한다.

## 4. 종목별 분석기 연결 규칙

공통 서버는 `exerciseId`로 다음 어댑터를 호출하도록 구현한다.

| 코드 | 담당 | 예정 어댑터 | 팀원이 제공할 결과 |
| --- | --- | --- | --- |
| `PUSHUP` | 차지환 | `server/analyzers/pushup.py` | `score`, `feedback` |
| `SQUAT` | 유현호 | `server/analyzers/squat.py` | `score`, `feedback` |
| `PLANK` | 유제훈 | `server/analyzers/plank.py` | `score`, `feedback` |

- 파일명은 **향후 공통 연결 어댑터의 목표 구조**이며 현재 파일이 존재한다는 뜻이 아니다. 팀원 소스 위치를 임의로 이동하지 않는다.
- 각 어댑터는 **기준 영상·사용자 영상·필요한 검증된 메타데이터를 입력**받아 최종 점수와 피드백을 반환한다.
- 점수 계산법과 반복 횟수·유지 시간 등 내부 특징 추출은 종목 담당자가 자유롭게 구현한다. 서버가 수치를 임의 변환해 점수를 만드는 행위는 금지한다.
- 현재 `ai-server/squat/run_squat_analysis.py`는 별도 CLI 단계 파이프라인이며 **`--expert-profile`, `--expert-facing`, `--user-facing`, `--output-dir`가 필수**다. 연결 어댑터에서 준비하고 `final-score.json`의 `calculated` 결과만 채택한다. `withheld`는 점수 미산출로 처리한다.
- **주의:** 현재 등록 영상의 `ai-server/analyze_pose.py`가 만드는 `poses/<referenceId>.json`은 스쿼트 파이프라인의 비교용 **expert profile과 동일한 구조가 아니다**. 추가 전처리 및 촬영 방향 확인이 필요하며 이 명세만으로 해결되지 않는다.
- Python 서버에서 YOLO 모델을 계속 재사용할 수 있으면 기동 시 1회 로드하는 방향을 권장한다. 기존 CLI 분석기는 우선 재사용하고, 실행시간 문제가 있을 때 최적화한다.

## 5. 작업 대기열·상태·타임아웃

### Spring Boot가 소유하는 상태

- `QUEUED`: 요청이 저장되어 실행 대기 중
- `EXTRACTING`: Python 분석 실행 시작(관절 추출·동작 분석 포함)
- `COMPARING`: 실제 비교 단계가 시작된 사실을 확인할 수 있을 때만 사용
- `COMPLETED`: 정상 점수·피드백이 **DB에 저장된 후**
- `FAILED`: 입력 부적합, 실행 실패, 제한시간 초과 등으로 완료 불가

**첫 연결 버전**은 `QUEUED → EXTRACTING → COMPLETED/FAILED`를 허용한다. Python이 중간 단계 이벤트를 제공하기 전까지 `COMPARING` 상태를 **추측해 표시하지 않는다**.

### 실행 정책

- 분석 작업은 PostgreSQL에 저장한다. **서버 메모리에만 작업을 보관하지 않는다.**
- Spring Boot는 대기 작업을 읽어 **한 번에 1건**씩 Python 서버에 전달한다. 작업 중복 실행 방지를 위해 DB 상태 전환을 원자적으로 처리한다.
- Python 내부 호출 제한시간 **최대 600초(초기 설정값)**, 실제 기준은 종목별 영상 테스트 후 조정. 사용자 업로드 요청에는 이 대기시간을 적용하지 않는다.
- Python 서버 연결 불가/503/일시적 통신 오류는 **자동 재시도 최대 1회**만 허용한다. 영상 불량·비교 불가·스키마 오류는 재시도하지 않는다.
- 서버 재시작 시 중단 작업을 감지해 원인과 시도를 기록한다. **완료 여부가 불명확한 작업을 무조건 중복 실행하거나 완료로 표시하지 않는다.** 재시작 복구·재시도 정책은 DB 구현 시 테스트한다.
- 분석별 `workDir`을 분리하고 결과 저장이 끝나면 임시 파일 정리 정책을 적용한다. 원본 영상·비교용 데이터는 별도 보존 정책을 따른다.

## 6. 파일·보안·환경 설정

- 기존 외부 업로드 제한 유지: **MP4/MOV/WebM, 최대 200MB, 최대 3분**. 확장자뿐 아니라 실제 파일 형식과 길이도 Spring Boot에서 확인한다.
- Python 서버는 **`127.0.0.1:8000`에서만** 실행하고 외부 네트워크로 공개하지 않는다. 실제 배포/별도 호스트 운영 시 서비스 간 인증 및 안전한 파일 전송/공유 볼륨으로 재설계한다.
- Python의 파일 경로는 지정된 업로드·작업 루트로 **정규화한 뒤 범위를 검사**하고, 임의 경로·경로 순회·외부 주소를 거부한다.
- 모델 파일과 원본 영상, 분석 중간 산출물은 Git에 넣지 않는다. 서로 다른 PC에서 실행하는 경우 **Windows 로컬 절대 경로는 그대로 사용할 수 없다**.
- Spring Boot → Python 호출은 현 스택에서 제공하는 **`RestClient`** 사용을 기본으로 한다. 연결 및 응답 타임아웃을 별도로 설정한다.
- Python 실행 환경은 프로젝트 전용 `ai-server/.venv`. FastAPI·Uvicorn·Pydantic 추가 설치/버전 고정은 구현 단계에서 수행한다.
- 예시 실행 명령(**서버 파일 구현 후에만 동작**):

```powershell
cd ai-server
.venv\Scripts\python.exe -m uvicorn server.app:app --host 127.0.0.1 --port 8000 --workers 1
```

- 예정 설정: `MOTIONBOOK_AI_URL=http://127.0.0.1:8000`, `MOTIONBOOK_AI_TIMEOUT_SECONDS=600`, 작업 동시 실행 `1`. 환경변수 이름은 이 문서의 **신규 제안**이며 아직 서버 설정에 적용하지 않았다.
- **기존 기준 영상 준비 기능은 유지**: `PoseAnalysisService`는 별도로 `analyze_pose.py`를 subprocess로 실행해 준비 상태를 만든다. 해당 단계는 사용자 영상 채점용 `/internal/analyze`와 다르며, 즉시 전면 교체하지 않는다.

## 7. 구현 순서와 확인 기준

1. **공통 Python 서버 골격**: 상태 확인 및 분석 요청 구조 검증. 가짜 점수 없이 미구현 종목은 명시적 오류 반환.
2. **Spring Boot 작업 접수·DB 대기열**: 실제 영상 저장, `analysisId` 발급, 상태 조회, 권한·준비 상태 검사.
3. **Java ↔ Python 통신**: 내부 API 실제 호출, 일치하는 응답 확인, 제한시간·연결 오류·유효성 실패 테스트.
4. **세 종목 어댑터 개별 연결**: 팀원의 기존 분석 코드를 감싸고 계산 실패는 정직하게 실패 처리. 스쿼트 기준 프로필/방향 등 필수 전처리 해결.
5. **유현호 결과 저장 연동**: 결과가 정상 저장된 경우에만 `COMPLETED` 및 결과 조회 가능.
6. **전체 흐름 시연 검증**: 전문가 등록 → READY → 영상 선택 → 사용자 영상 업로드 → 상태 조회 → 실제 점수·피드백 확인.

### 최소 완료 조건

- 세 종목 모두 **같은 사용자 API**에서 각자 올바른 분석기로 분기한다.
- 분석 요청은 Python 실행을 기다리지 않고 `analysisId`를 반환한다.
- 사용자/기준 영상 ID와 운동 종목을 잘못 조합하면 실행 전 거부한다.
- 파일/모델/관절 추출/점수 계산 실패를 성공으로 표시하지 않는다.
- 유현호 결과 저장 기능이 준비되지 않았을 때 분석 완료를 가장하지 않는다.
- Spring Boot 재시작, Python 미기동, 시간 초과, 중복 요청에 대한 실패·복구 처리를 검증한다.

## 8. 팀에 전달할 사항

- **유현호:** 스쿼트 분석 결과를 `score(0~100)` + `feedback[]`로 변환할 수 있게 어댑터 입력/출력 확인. 별도로 자신의 결과 저장 기능과 Spring Boot 통합 지점 제공.
- **유제훈:** 플랭크 분석기의 입력 조건과 `score(0~100)` + `feedback[]` 출력 규칙 공유. 기존 로그인·권한 기능에서 사용자 UUID를 제공.
- **차지환:** 공통 Python 서버·작업 대기열·Spring Boot 호출, 푸쉬업 분석기 어댑터, 기준 영상/사용자 영상 연결 담당.

**팀 합의가 필요한 것은 공유 계약 변경에 해당하는 경우뿐**이다. 각 종목의 점수 계산 방식은 담당자가 독립적으로 결정한다.
