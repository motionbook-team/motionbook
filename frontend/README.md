# MotionBook Frontend

React 19 · Vite 8 · React Router 8 기반 화면 프로젝트입니다.

## 시작

```powershell
cd D:\academy\motionbook\frontend
npm ci
npm run dev
```

## 검사

```powershell
npm run lint
npm run format:check
npm run test:routes
npm run build
```

## 수정할 위치

- `src/pages/`: 페이지별 화면 구현 (사용자/전문가/운영자)
- `src/components/`: 공통 헤더·운동 카드·카메라
- `src/context/`: 페이지 사이에서 공유하는 임시 상태
- `src/data/demoData.js`: 운동 3종과 전문가 **시연 데이터**
- `src/services/`: Spring Boot와 연결할 API 함수
- `src/App.jsx`: 페이지 주소 연결

상세 설명은 [../docs/FRONTEND_STRUCTURE.md](../docs/FRONTEND_STRUCTURE.md)를 참조하세요.

**참고:** 현재 카메라 녹화와 파일 선택은 브라우저에서만 동작합니다. 영상 서버 저장, 로그인, 결제, YOLO 결과 출력은 구현되지 않았습니다. 헤더의 사용자·전문가·운영자 역할 전환도 실제 로그인 권한을 의미하지 않습니다.
