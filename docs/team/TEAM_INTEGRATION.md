# 프론트엔드 이식 및 팀 통합 기록

## 이식 범위

- 원본: `D:\academy\MotionToMotion`
- 팀 저장소: `D:\academy\motionbook`
- 프론트엔드: `frontend/`에 React 프로젝트를 독립 실행 가능한 형태로 이식
- `backend/`, `ai-server/` 및 Git 저장소 이력: 변경하지 않음
- API 초안·프론트엔드 구조 문서: `docs/`에 배치

## 담당별 주요 화면

| 담당 | React 페이지 |
| --- | --- |
| A | `ExpertsPage`, `ExpertDetailPage`, `ExpertManagePage`, 운영자 회원·신고 영역 |
| B | `HomePage`, `LibraryPage`, `ExerciseDetailPage`, `StudioPage`, 카메라 컴포넌트, 운영자 영상 영역 |
| C | `ReportPage`, `HistoryPage`, 결제·구매 내역 및 전문가 판매 현황(추가 구현) |

현재 운영자 영역은 `AdminPage`에 시연 카드만 있으며, 실제 관리 페이지로 분리하는 작업은 남아 있습니다.

## 서버 연동 경계

1. `frontend/src/services/`의 API 함수는 **호출 준비만 된 상태**입니다.
2. Spring Boot는 향후 `backend/`, YOLO 분석 서비스는 `ai-server/`에 구현합니다.
3. `frontend/vite.config.js`는 개발 중 `/api`를 `http://localhost:8080`으로 전달합니다.
4. API와 관절 데이터의 실제 규격은 [API_SPEC.md](../API_SPEC.md)를 검토하고 팀이 합의해야 합니다.
5. 화면 역할 전환은 데모 기능일 뿐 실제 접근 제한이 아닙니다.

---

## 2026-11-14 추가 — 차지환 담당 API의 팀 연동 협의 대기

> 이 절은 현재 소스를 점검해 발견한 **공유 API 협의 사항**입니다. 아래 항목은 합의·구현 완료로 간주하지 않습니다. 위의 이식 당시 설명은 과거 상태이므로 현재 구현 여부는 실제 코드를 기준으로 확인합니다.

| 협의 상대 | 현재 코드에서 확인된 상태 | 확정할 내용 |
| --- | --- | --- |
| 유제훈 ↔ 차지환 | 전문가 영상 관리 API가 요청의 `expertId`로 소유권을 판단하고 프론트에서 임시 전문가 UUID를 전송함. `/api/admin/references` 계열에도 운영자 역할 검증이 연결되지 않음 | 로그인 세션의 회원 UUID와 전문가 UUID 연결, `/experts/me/references`의 본인 인증, 관리자 영상 API 역할 검증, 401/403 규칙, 등록·수정·삭제 요청 필드 및 신규 운동명 처리 |
| 차지환 ↔ 유현호 (결과) | `POST /api/analyses`가 `analysisId`를 발급하고 두 분석 경로가 결과 저장 인터페이스 및 임시 저장 구현을 이용함 | `analysisId`, `analysis_mode`, `QUEUED/EXTRACTING/COMPARING/COMPLETED/FAILED/NOT_COMPARABLE` 상태, 결과 저장 완료 시점 및 조회 응답 계약 |
| 차지환 ↔ 유현호 (구매) | 유료 영상의 공개 재생·공통 분석·정밀 분석은 현재 구매 권한 확인 대신 거부함 | 서버에서 확인할 구매자·대상 식별자, 무료/유료 이용권 검증 함수 또는 API, 취소·환불 시 권한 회수, 다중 영상/패키지 도입 시 구매 단위 |
| 차지환 ↔ 운동별 AI 담당 ↔ 유현호 | Python 공통 비교는 `/internal/analyze/common`(schemaVersion 2), 정밀 분석은 `/internal/analyze/precision`(schemaVersion 1)로 분리되어 있음 | 두 분석의 요청·응답 스키마, 100점 점수·피드백, 비교 불가 판정, 결과 저장·표시 필드 및 오류 전달 방식 |

**변경 협의 원칙:** 공유 API의 경로·요청/응답 필드·형식·상태·권한이 달라질 때 관련 담당자와 합의합니다. 내부 구현을 정리한다는 이유만으로 다른 팀원의 API나 저장소를 변경하지 않습니다.
