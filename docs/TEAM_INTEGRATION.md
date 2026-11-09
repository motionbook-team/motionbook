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
4. API와 관절 데이터의 실제 규격은 [API_SPEC.md](./API_SPEC.md)를 검토하고 팀이 합의해야 합니다.
5. 화면 역할 전환은 데모 기능일 뿐 실제 접근 제한이 아닙니다.
