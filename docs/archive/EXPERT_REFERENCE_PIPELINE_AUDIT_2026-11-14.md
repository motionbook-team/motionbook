# 전문가 기준 영상 등록·공통 분석·벡터 검색·관리자 검토 구현 대조표

> 점검일: 2026-11-14
> 범위: 집 PC `C:\Users\hun\Documents\motionbook`의 기존 문서 5개와 현재 소스코드 정적 대조
> 판정 규칙: '구현'은 호출/저장 코드가 있다는 뜻이며, 운영환경에서 전 과정이 성공했다는 보증이 아니다. '일부 구현'은 전체 계약 중 일부만 있다. '미구현'은 해당 핵심 연결 코드가 확인되지 않는다.
> **이번 작업은 설계·구현 대조 및 관리자 검토 범위 확인만 수행했다. DB·영상·API·프론트 동작 변경 없음.**

## 1. 근거로 사용한 문서 5개

1. `REFERENCE_POSE_FLOW.md` — 전문가 업로드 시 YOLO 관절 추출과 등록 상태.
2. `COMMON_COMPARISON_V2.md` — 종목 비종속 공통 프로필과 사용자 영상 비교·결과 저장.
3. `EXERCISE_IDENTITY_VECTOR_MATCHING_SPEC.md` — 운동명 원문 보존, 벡터 후보 검색, 영상 근거, 전문가 확인 및 MATCHABLE.
4. `API_SPEC.md` — 등록/조회/분석/결과/운영 API 및 팀 책임 경계.
5. `TEAM_INTEGRATION.md` — 팀원별 프론트/서버 분리와 공용 연결 규칙.

주의: `API_SPEC.md`, `TEAM_INTEGRATION.md`의 'API 미구현·시연용' 설명은 작성 당시 기준이다. 현재 구현 판정은 소스코드를 우선한다. `EXERCISE_IDENTITY_VECTOR_MATCHING_SPEC.md`는 본문에서 '설계 확정안(미구현)'이라고 명시한다.

## 2. 요구 단계별 현재 판정

| 순서 | 요구 기능 | 판정 | 현재 코드 근거 / 남은 차이 |
| --- | --- | --- | --- |
| 1 | `/expert/manage` 영상·운동명·촬영 방향 입력 및 업로드 | 구현 | `frontend/src/components/videos/VideoManagePanel.jsx`의 `register()` → `referenceApi.registerMine()` |
| 2 | 서버에 원본 영상 저장, UUID 발급, 처리 중 등록 | 구현 | `ReferenceController.create()` → `VideoFiles.save(..., "references")`, `VideoCatalog.save()`; 초기 `PROCESSING` |
| 3 | 등록 후 YOLO Pose 관절 추출 | 구현, 실영상 검증 기록 있음 | `PoseAnalysisService.analyze()` → `ai-server/analyze_pose.py`, `uploads/poses/<referenceId>.json`; `REFERENCE_POSE_FLOW.md`의 기존 검증 기록 |
| 4 | 공통 분석용 기준 프로필 생성 및 READY/FAILED | 구현, 실영상 검증 기록 있음 | `build_common_profile.py` 호출, `uploads/profiles/<referenceId>.json` 생성 성공 후 `READY` 처리. 2026-11-13 통합 테스트 기록은 `COMMON_COMPARISON_V2.md` 참조 |
| 5 | 사용자 영상과 기준 영상을 종목 비종속 공통 엔진으로 비교 | 구현, 품질 검증은 미완료 | `AnalysisWorkflowService` 및 `/internal/analyze/common` 경로. 같은 영상끼리의 비교 성공은 정확도 보증이 아님 |
| 6 | 결과 저장·조회 | 일부 구현 | 대체 `AnalysisResultStorage`, `/api/analyses/{id}/result`, `/details` 등 구현. 유현호님 본 저장 모듈과 스키마 정합성/인증은 아직 통합 확인 필요 |
| 7 | 전문가 입력 운동명을 확정 전 **원문 보존**하고 AI 판별 의뢰 | 명세 대비 미구현 | 현재 `ReferenceExerciseController.resolve()`는 일치하지 않는 이름이면 `reference_exercises`에 즉시 새로운 종목을 INSERT. 신규명 확정 보류 정책과 충돌 |
| 8 | 텍스트·동작 임베딩 저장, 유사 교본 검색 및 근거 기록 | 미구현 | `EXERCISE_IDENTITY_VECTOR_MATCHING_SPEC.md`의 `reference_identity`, `reference_text_embeddings`, `reference_motion_embeddings`, 후보/이력/감사 테이블은 현 Flyway V1~V10에 없음. 코드에서도 생성·검색 흐름 확인되지 않음 |
| 9 | 입력명과 영상이 일치하는지 검증, 장비·지지면·가림 정보 UNKNOWN 처리 | 미구현 | 현재 Pose/프로필 생성은 관절 추적·공통 비교 준비 단계. 명세의 장비 식별·세부 종목 판별·근거 보존은 별도 미구현 |
| 10 | 전문가가 AI 판별 확인/수정/보류 | 미구현 | 설계된 `GET/PATCH /api/experts/me/references/{id}/identity`와 `CONFIRM/CORRECT/DEFER` 화면·이력 확인되지 않음 |
| 11 | MATCHABLE 적합성 검사 후 교본 비교, 불일치 시 무점수 처리 | 일부 구현 | 공통 비교의 NOT_COMPARABLE는 구현되었으나 **벡터+영상 속성 기반 MATCHABLE 판정**은 미구현. 현재 READY와 MATCHABLE을 동일시하면 안 됨 |
| 12 | `/admin`에 영상 목록/처리 상태 표시, 숨김·삭제 | 구현 | `ReferenceController`의 `GET /api/admin/references`, `PATCH .../{id}`(hidden), `DELETE .../{id}`; `AdminVideoPanel.jsx` |
| 13 | **RAG/벡터 판별 근거를 관리자에게 전달** | 미구현·설계 범위 불일치 | 벡터 검색/근거 생성이 미구현. 기존 5개 문서는 관리자에게 AI 판별 근거를 제출하는 API·결재 계약을 확정하지 않음 |
| 14 | **관리자가 운동 판별을 검토·승인·반려·보류** | 미구현·합의 필요 | 기존 벡터 명세는 **전문가 확인** 중심. 현재 관리자 화면에는 분석 근거와 승인 액션이 없음. 기존 숨김/삭제를 승인/반려 기능으로 오인하면 안 됨 |
| 15 | 관리자 권한·감사 이력·재심사·원본 보존/실패 복구 | 미완료 | 새 판별 이력/관리자 결정 로그/재처리 정책 미연결. 기존 `expertId` 개발용 전달 및 결과 소유권/권한 연결도 미완료 |

### 유사하지만 혼동하면 안 되는 기존 테이블

`backend/src/main/resources/db/migration/V9__reference_exercise_catalog_and_requests.sql`에는 `reference_exercise_requests`의 `PENDING/APPROVED/REJECTED`가 존재한다. **이는 신규 운동 종목 제안용 테이블**이며, 개별 영상의 AI 판별 승인 흐름이라고 볼 수 없다. 검색한 현재 백엔드/프론트 코드에서 이 테이블을 처리하는 관리자 API나 UI는 확인되지 않았다.

또한 현재 `ReferenceController.adminList()`는 준비 중·비공개 영상까지 포함해 목록을 보여줄 뿐, RAG 판별 결과를 관리자에게 전달하는 기능이 아니다.

## 3. 사용자 요구와 기존 명세 사이의 미확정 사항 — 관리자 검토

**사용자 요구:** `/expert/manage`에 전문가 영상을 등록 → 공통 YOLO 분석 → 벡터 검색·영상 근거 판별(RAG 관련 기능) → **관리자 화면으로 판별 근거 전달 및 검토**.

**기존 명세:** 근거가 모호할 때 `NEEDS_REVIEW`로 두고 **전문가 본인이** `CONFIRM/CORRECT/DEFER`를 수행한다. 모든 영상을 관리자 승인 대기로 보내는 설계는 아니다.

따라서 다음은 현재 설계의 '확정 기능'으로 간주하지 않는다. 구현 전 팀 협의가 필요하다.

1. **최종 판단 주체:** 전문가 본인 확인만으로 끝나는지, 관리자 별도 검토가 필요한지, 두 단계 모두 필요한지.
2. **관리자 검토 대상:** 모든 영상인지, AI 판별 불확실/입력명 불일치/신고 영상만인지.
3. **관리자 액션 및 상태:** 승인·정정 요청·반려·보류의 의미와, 기존 `PROCESSING/READY/FAILED` 및 `NEEDS_REVIEW`와의 관계.
4. **근거 화면:** 전문가 입력 운동명, 영상 미리보기, 판별 운동군/변형 후보, 관찰 속성, 관찰 불가 항목, 후보별 근거/모델 버전 및 판정 변경 이력.
5. **공개·비교 정책:** 검토 전 공개 가능 여부와 `MATCHABLE` 여부를 별도 판단하고, 거부된 매칭의 점수 생성을 차단.
6. **책임 분리:** 기존 `API_SPEC.md`상 영상 등록·분석 접수는 차지환, 회원·전문가·운영 화면은 유제훈, 결과 저장·조회는 유현호. **새 관리자 AI 판별 검토의 최종 API/화면 담당은 합의되지 않았다.**

### 혼동 방지를 위한 상태 구분

- `PROCESSING/READY/FAILED`: 영상 관절 추출·공통 프로필 준비 상태. **관리자 승인 여부가 아님.**
- `PENDING/AUTO_CONFIRMED/NEEDS_REVIEW/EXPERT_CONFIRMED/UNRESOLVED`: 새 벡터 명세에서 제안한 **교본 운동 식별 상태**. 아직 미구현.
- `MATCHABLE`: 사용자 영상과 신뢰 가능하게 비교할 수 있는 **조건부 자격 판정**. 단순 READY와 다름.
- 관리자 승인 상태: **현재 명세에서 확정되지 않음.** 기존 상태에 임의로 끼워 넣지 말고 별도 협의해야 함.

## 4. 다음 작업과 완료 판정 기준

| 우선 | 작업 | 완료 조건 |
| --- | --- | --- |
| 1 | 관리자 검토 범위·판정권·담당 확정 | 어떤 영상이 누구에게 전달되고 누가 최종 확정하는지 문서 합의 |
| 2 | 기존 운동명 즉시 생성 로직과 원문 보존 명세의 충돌 해소 | 미검증 신규 운동명을 확정 운동으로 자동 생성하지 않음; 원문과 역사 보존 |
| 3 | 벡터 저장 인프라 안전 검증 | 기존 DB 백업/복구 검증 후 pgvector 사용 가능, 신규 마이그레이션에만 확장 반영 |
| 4 | 텍스트 후보·영상 특징·판별 근거 구현 | 영상별 원문·후보·속성·UNKNOWN·판별 버전 기록 및 조회 |
| 5 | 전문가 확인 / 관리자 검토(합의된 범위) 연동 | 실제 판별 근거 표시, 승인/정정/보류, 권한·감사 이력 |
| 6 | MATCHABLE 게이트와 공통 비교 연결 | 잘못된 교본 자동 선택 금지, 비교 불가 시 점수 미생성 |
| 7 | 실영상·권한·재시도 통합 검증 | 업로드→분석→근거 검색→검토→교본 조회/사용까지 검증 |

**금지:** 기존 PostgreSQL 볼륨 삭제·교체, 기존 Flyway V1~V10 수정, 실제 서비스용 기준 영상 이동/삭제, 운영 승인 상태를 추정해 자동 공개, 팀원 소유 결과 저장 모듈 무단 변경.

## 5. 이번 점검의 한계

- 5개 명세와 현재 Java/Python/React/Flyway 소스의 정적 대조를 실시했다.
- `COMMON_COMPARISON_V2.md`에 **2026-11-13 실영상 통합 성공 기록**이 있으나, 이번 점검에서 그 테스트를 새로 재현하지는 않았다.
- 현 데이터베이스의 레코드 수·활성화된 확장·서버 실행 중인 인스턴스 상태는 이번 점검에서 검사하지 않았다.
- **결론:** '전문가 등록 → YOLO/공통 프로필 준비'는 구현된 기반이고, '자유 운동명 벡터 판별 → 검토/승인 → MATCHABLE'은 아직 구현 전이며, 특히 **관리자 승인 부분은 기존 명세의 전문가 확인 흐름과 별도로 합의해야 한다.**
