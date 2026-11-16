## 기준 영상 자동 분석 (2026-11-11)

- 전문가 화면: `http://127.0.0.1:5173/expert/manage`. 종목을 선택하지 않고 제목·가격·영상으로 등록할 수 있습니다.
- 등록 API: `POST /api/experts/me/references` (multipart: `video`, `title`, `priceKrw`, 개발용 `expertId`; `exerciseId`는 기존 3종 라이브러리 검색을 위한 **선택 항목**입니다).
- 파일 검사 후 `PROCESSING`으로 등록하며 로컬 YOLO Pose 분석을 자동으로 시작합니다. 지정한 검사 기준을 충족하면 `READY`, 못 충족하면 `FAILED`이며 화면에 재촬영 안내가 나옵니다.
- 프레임 약 5개/초를 검사합니다. 어깨~발목 핵심 12개 관절 중 6개 이상이 신뢰도 0.30 이상인 프레임이 70% 이상이면 통과합니다. **초기 검증 규칙**이며 자세 정확성을 검증하는 것은 아닙니다.
- 결과 좌표는 `backend/uploads/poses/<referenceId>.json`에 저장됩니다. 기존 로그인·결제·사용자 영상 자세 채점 API는 별도 미연동입니다.
- 개발 환경에서는 Python 3.12 가상환경 `ai-server/.venv`에 `pip install -r ai-server/requirements.txt`를 실행해야 합니다. Spring Boot 실행 경로는 `backend/`, 모델은 `yolo26n-pose.pt`입니다.
- 실제 등록한 푸시업 기준 영상: `referenceId=1ba5ac1a-22b8-401b-bd05-c1b85d1a7d2d`, 종목 연결 `PUSHUP`, 영상 `motion/push_up.mp4`, 동작 분석 통과율 76/78 (97.44%), `READY` 확인.
- YOLO 통과는 움직임을 추적할 수 있다는 의미이며 정답 자세의 운동학적 보증이 아닙니다.
