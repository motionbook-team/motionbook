# MotionBook

**YOLO Pose 기반 운동 자세 분석 팀 프로젝트**

전문가가 등록한 기준 운동 영상과 사용자의 운동 영상을 비교하여 자세 차이와 피드백을 보여주는 웹서비스를 개발합니다.

## 저장소 구성

| 경로 | 내용 | 상태 |
| --- | --- | --- |
| [frontend/](./frontend/) | React + Vite 사용자·전문가·운영자 화면, 촬영 UI | 기본 화면 구현 |
| [backend/](./backend/) | Spring Boot API 및 데이터 저장 | 초기 폴더 |
| [ai-server/](./ai-server/) | Python / YOLO Pose 분석 | 초기 폴더 |
| [docs/](./docs/) | API 초안 및 React 화면 구조 안내 | 문서 추가 |

현재 **React UI는 시연 단계**이며 실제 인증·결제·서버 영상 업로드·AI 분석은 연결되지 않았습니다.

## 프론트엔드 실행

```powershell
cd D:\academy\motionbook\frontend
npm ci
npm run dev
```

개발 서버가 출력하는 주소(기본 `http://localhost:5173`)로 접속합니다.

### 기본 검사

```powershell
cd D:\academy\motionbook\frontend
npm run lint
npm run format:check
npm run test:routes
npm run build
```

## 팀 역할 및 운동 종목

- **A · 유재훈:** 회원·전문가·운영 관리 관련 화면
- **B · 차지환:** 운동 라이브러리, 운동·영상 상세, 촬영·업로드 관련 화면
- **C · 유제훈:** 결제, 결과·피드백, 마이페이지 관련 화면
- **공통:** 푸시업·스쿼트·플랭크 중 각자 운동 1종의 기준 영상 등록 실습 및 종목별 분석 책임 협의

자세한 폴더별 작업 위치는 [docs/FRONTEND_STRUCTURE.md](./docs/FRONTEND_STRUCTURE.md), 서버 연결을 위한 API 초안은 [docs/API_SPEC.md](./docs/API_SPEC.md)를 확인하세요.

## 협업 원칙

담당자가 자신의 페이지 내부 코드를 수정하는 것은 자유지만, **공통 API 요청·응답, 회원/영상 식별자, YOLO 결과 형식**을 바꿀 때는 관련 담당자와 함께 합의합니다. 최종 인증과 결제 권한 검증은 반드시 서버에서 수행해야 합니다.
