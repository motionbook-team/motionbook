# MotionBook 프론트엔드 구조 안내

> **보관 문서:** 초기 프론트엔드 구조 기록입니다. 아래 '미구현' 설명은 작성 당시 상태이며, 현재 기능 상태와 다를 수 있습니다.
>
> React 19 + Vite 8 + React Router 8 기준. 현재 화면은 **시연용 프론트엔드**입니다.
> React 화면 분리는 완료했지만 Spring Boot, 실제 YOLO 비교, DB, 로그인, 결제는 구현된 상태가 아닙니다.

## 폴더 구조

```text
frontend/src/
├─ main.jsx                  # React 시작점 + HashRouter
├─ App.jsx                   # 페이지 URL 연결, 공통 머리글/바닥글
├─ pages/                    # 화면별 파일 (다른 사람 화면 수정 최소화)
│  ├─ HomePage.jsx
│  ├─ LibraryPage.jsx
│  ├─ ExerciseDetailPage.jsx
│  ├─ StudioPage.jsx
│  ├─ ReportPage.jsx
│  ├─ HistoryPage.jsx
│  ├─ ExpertsPage.jsx
│  ├─ ExpertDetailPage.jsx
│  ├─ ExpertManagePage.jsx
│  └─ AdminPage.jsx
├─ components/
│  ├─ layout/                # 전 역할 공통 헤더·푸터
│  ├─ exercises/             # 홈/라이브러리 공유 카드
│  └─ camera/                # 실제 브라우저 카메라·녹화
├─ context/
│  ├─ AppContext.jsx         # 현재 선택 영상/운동 및 시연용 공유 상태
│  └─ appContext.js          # 상태를 읽는 useApp() 훅
├─ data/demoData.js          # 임시 운동 3종 및 전문가 샘플
├─ services/
│  ├─ apiClient.js           # Spring Boot 공통 HTTP 요청
│  ├─ exercises.js           # 운동 조회 API 연결 위치
│  ├─ references.js          # 전문가 기준 영상 조회·등록 연결 위치
│  └─ analyses.js            # 사용자 분석 요청·상태·결과 연결 위치
├─ App.css                   # 페이지 공통 디자인
└─ CameraUpload.css          # 업로드 영역 스타일
```

## 팀별 권장 수정 위치

| 담당 | 주로 수정할 화면·코드 | 공통 연결 |
| --- | --- | --- |
| A (회원·전문가·운영) | `ExpertsPage`, `ExpertDetailPage`, `ExpertManagePage`, `AdminPage` | 회원/전문가 API, 권한 |
| B (운동·영상·콘텐츠) | `HomePage`, `LibraryPage`, `ExerciseDetailPage`, `StudioPage`, `components/camera/` | 운동·영상 API, 결제 연결은 담당 합의에 따름 |
| C (결제·분석 결과·마이페이지) | `ReportPage`, `HistoryPage` | 구매·분석 결과 API |

운동별 AI 분석(푸시업·스쿼트·플랭크)은 **각 종목 담당자가 별도로 책임**집니다. 프론트 화면의 담당과 AI 계산 책임을 혼동하지 마세요.

## 페이지 이동 원리

- `main.jsx`: `HashRouter` — `file:///...` 단일 HTML에서도 이동 가능하도록 선택.
- `App.jsx`: `#/library`, `#/studio`, `#/experts/1` 등의 실제 페이지 등록.
- `context/AppContext.jsx`: `go('library')`, `go('detail', exerciseId)` 등 공통 이동 함수.
- 운동 상세는 `#/exercises/:exerciseId`, 전문가 상세는 `#/experts/:expertId`로 주소에서 ID를 읽습니다.

## 실제 서버 연결 시 작업 순서

1. [API_SPEC.md](../API_SPEC.md)를 기준으로 **exerciseId / expertId / referenceId / analysisId** 필드 의미 합의.
2. Spring Boot 컨트롤러 구현 후 `.env.example`을 참고하여 `VITE_API_BASE_URL` 설정.
3. `services/`의 함수 응답으로 `data/demoData.js` 임시 데이터를 교체.
4. `StudioPage`에서 `analysisApi.submit` 요청·로딩·실패·재시도 처리 구현.
5. `ReportPage`와 `HistoryPage`가 실제 분석 응답/저장된 기록을 표시하게 변경.
6. 인증/권한/실제 결제 검증은 **프론트가 아닌 서버에서도 반드시 처리**.

## 공통 변경 규칙

- 자기 담당 페이지의 디자인과 내부 함수는 자유롭게 수정.
- `App.jsx`, 공통 컴포넌트, `demoData.js`, `AppContext.jsx`, `services/`의 **공개 함수와 API 입출력 형식**을 바꿀 때는 영향받는 담당자와 합의.
- 프론트엔드가 `role`을 바꾸는 것은 데모용. 실제 로그인 계정의 접근 권한을 의미하지 않습니다.
- 전문가 등록 폼의 영상 선택은 현재 **서버 업로드가 아닌 파일명 임시 표시**입니다.
- 사용자가 업로드한 영상은 브라우저 object URL로만 미리보기 가능하며 서버에 업로드되지 않습니다.
- 결과 페이지의 그래프와 피드백은 예시이며 실제 YOLO 산출값으로 오해하지 않도록 유지합니다.

## 실행 및 검사

```powershell
cd D:\academy\motionbook\frontend
npm ci
npm run dev
npm run lint
npm run build
npm run test:routes
npm run format:check
```

**팀 저장소에는 React 소스와 빌드 설정을 이식했습니다.** 예전 단일 HTML 생성 도구는 이식하지 않았으며, 이 저장소에서는 `npm run dev`로 화면을 확인합니다.