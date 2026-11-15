# MotionBook 공통 영상 비교 개편 — 구현·연동 명세

> 상태: 공통 비교 엔진과 내부 API 구현. 실영상 정확도 검증 및 팀원 결과 저장·정밀 분석 화면 연동은 미완료.

## 확정 구조
- 전문가 영상 비교는 종목과 무관한 공통 분석 엔진을 사용합니다.
- 기존 푸시업·스쿼트·플랭크 정밀 분석기는 `/internal/analyze/precision` 또는 하위 호환 `/internal/analyze`(v1)로 유지합니다.
- 사용자 공개 API `/api/analyses`는 유지하고, 내부 요청만 공통 분석 v2로 전환합니다.
- 동작 분석 탭 `/precision`은 정밀 분석 전용이며, 실행 API 연결은 팀원 분석기 준비 후 진행합니다.

## 전문가 영상 준비
1. 전문가 영상 등록 후 `PoseAnalysisService`에서 YOLO 관절 정보를 추출합니다.
2. `build_common_profile.py`에서 `uploads/profiles/<referenceId>.json` 프로필(v2)을 생성합니다.
3. 프로필 생성에 성공해야 READY 처리합니다. 실패 시 원본 영상을 삭제하지 않습니다.
4. 기존 READY 영상에 프로필이 없으면 새로운 분석 접수는 거부합니다. `backfill_common_profiles.py`를 활용하면 기존 관절 JSON으로 보완 가능합니다.

## API 계약
- 신규 내부 API: `POST /internal/analyze/common`
- 요청: `schemaVersion:2`, `analysisId`, `referenceId`, `exerciseId(선택)`, `analysisMode:COMMON_COMPARISON`, `userVideoPath`, `referenceProfilePath`, `workDir`.
- 응답: `schemaVersion:2`, `analysisId`, `exerciseId`, `analysisMode`, `score`, `feedback`, `confidence`, `mode`, `differences`, `profileVersion`.
- 백엔드에서는 범위·식별자·모드·버전을 검증하고 기존 결과 저장 계약에 점수·피드백을 전달합니다.
- 부가 결과는 `analysis-runs/<analysisId>/common-result.json`에 저장하며, 완료 후 `GET /api/analyses/{analysisId}/details`로 조회합니다.
- 로그인·소유권 검증 미연동 상태이므로 결과 조회 API를 실서비스에 노출하기 전 인증 연동이 필요합니다.

## 점수 해석
- COCO-17 2D 관절 좌표에서 각도·가시성 정보를 구합니다. 정적 자세는 각도 중앙값·흔들림, 움직이는 동작은 동적 시간 정렬을 사용합니다.
- `score`는 전문가 영상과의 **2D 영상 유사도**이며 자세의 절대적 정확도·안전성을 보증하지 않습니다.
- `confidence`는 관절 관측률 기반 데이터 품질 지표로, 통계적으로 보정된 확률이 아닙니다.
- 촬영 방향이 크게 다르거나 인식·동작 구분이 어려우면 실패 처리합니다.
- 점수 가중치, 임계값, 처리 시간은 실제 다양한 촬영 영상으로 별도 검증해야 합니다.

## 미완료 작업 및 담당 경계
- 현호님: `AnalysisResultStorage` 실제 저장 구현 연결. 이 연결이 없으면 COMPLETED 처리하지 않습니다.
- 제훈님: 플랭크 정밀 분석기를 포함한 별도 동작 분석 탭 실행·결과 기능 연결. 기존 운동별 알고리즘을 변경하지 않습니다.
- 공통: 로그인·유료 이용 권한·분석 상세 결과 접근 권한 검사.
- 품질: 실영상으로 반복 구간 탐지, 동일/다른 동작, 촬영 방향·가림·피사체 수 변화, 점수 보정 테스트.

## 실행 확인
`cd ai-server && .venv/Scripts/python.exe -m unittest discover -s server -p test_*.py -q`
`cd frontend && npm run lint && npm run build`

기존 `docs/PYTHON_EXECUTION_SPEC.md`에서 운동별 어댑터를 정의한 v1 규칙은 정밀 분석 경로에 한해서만 유지합니다.

## 2026-11-13 실제 통합 테스트 기록

- 독립 PostgreSQL 테스트 DB에 Flyway 1~7 마이그레이션을 적용했습니다.
- 실제 14.57초 MP4로 전문가 영상 등록 → YOLO 관절 추출 → 공통 프로필 생성 → READY 확인까지 통과했습니다.
- 같은 영상을 사용자 입력으로 제출한 공통 비교: QUEUED → EXTRACTING → COMPLETED, 점수 100.0, 관절 관측률 0.863. 결과 저장 테이블과 /api/analyses/{id}/result 및 /details 조회 성공.
- 기존 푸시업 정밀 분석: 별도 /api/precision-analyses로 제출, COMPLETED, 점수 100.0, DB 결과 조회 성공.
- UTF-8 JSON 피드백의 실제 한글 보존 확인. PowerShell 터미널 표시는 인코딩에 따라 깨질 수 있습니다.
- Python 회귀 테스트 38건 통과. Java 테스트 13건 중 11건 통과, 2건 건너뜀. 프론트엔드 린트 오류 0건 및 빌드 성공.
- **제한 사항:** 동일 영상 100점은 영상 비교 경로의 일관성 테스트이며 자세 정확도 검증은 아닙니다. 스쿼트는 정밀 기준 프로필 생성기를 연결했지만 적합한 스쿼트 영상을 이용한 실제 분석은 미검증입니다. 플랭크 정밀 분석 구현 파일이 현재 저장소에 없어 실행 경로를 비활성화했습니다.
- 현호님 결과 저장 모듈이 아직 없어서 기존 AnalysisResultStorage 계약을 유지하는 대체 저장 구현을 추가했습니다. 기존 팀원 저장 구현이 연결되면 저장 계약과 조회 테이블의 일치를 확인해야 합니다.
- 로그인/분석 결과 소유자 검증과 유료 권한 검사는 아직 미연동이므로 실제 서비스 공개 전에 완성해야 합니다.

## 분석 상태 구분 (2026-11-13, V8)

- `QUEUED`: 요청 접수 후 대기
- `EXTRACTING`: AI 처리 시작 및 관절 추출 진행
- `COMPARING`: AI 응답 수신 후 결과 검증·저장 중 (현재 백엔드의 실제 전환 시점)
- `COMPLETED`: 검증된 점수·피드백을 DB에 저장하고 작업 완료 처리까지 성공
- `FAILED`: 요청 오류, 기준 데이터 결함, AI 서버 장애, 결과 저장 오류 등 시스템 처리 실패
- `NOT_COMPARABLE`: 처리 중 얻은 영상 정보로 신뢰 가능한 점수를 산출할 수 없음

**판정 조건**: AI가 HTTP 422를 반환했다고 모두 비교 불가로 처리하지 않습니다. 응답 코드가 `NOT_COMPARABLE`, `POSE_NOT_DETECTED`, `VIEW_MISMATCH`, `VIDEO_REJECTED` 중 하나일 때만 `NOT_COMPARABLE`로 분류합니다. 다른 입력·모델·프로필 오류나 서버 장애는 `FAILED`로 저장합니다. 세부 사유는 `error_code`와 `error_message`에 보존합니다.

두 종료 상태 모두 `finished_at`을 기록하고 프론트엔드의 상태 확인을 중단합니다. `NOT_COMPARABLE`에서는 점수·유사도 결과 저장을 수행하지 않고 재촬영 안내를 표시합니다. 결과 조회는 `COMPLETED`에서만 허용합니다. 기존 분석 기록은 유지하며 Flyway V8에서 상태 체크 제약을 확장합니다.

별도 DB를 이용한 검증: 공통 비교·정밀 분석 각각 `NOT_COMPARABLE` 종료와 결과 미저장 확인, `INVALID_INPUT`과 `BUSY`는 `FAILED` 확인. Java 단위 테스트와 프론트 빌드 통과.

추가 개선 필요: 현재 AI 응답이 동기 처리이므로 `COMPARING` 전환은 실제 유사도 계산 시작 시점이 아닌 결과 저장 직전입니다. 추출/비교 구간을 실시간으로 정확히 표시하려면 AI 서비스의 단계별 진행 알림을 별도로 연동해야 합니다.
