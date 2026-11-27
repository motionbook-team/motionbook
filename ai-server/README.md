# MotionBook AI 분석 서버

공통 분석 서버는 **FastAPI(127.0.0.1:8000)** 입니다. Spring Boot(8081)가 내부 요청을 보내며, 프론트엔드에서는 직접 호출하지 않습니다.

## 실행

저장소 최상위에 `yolo26n-pose.pt` 모델 파일이 있어야 합니다.

```powershell
cd ai-server
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn server.app:app --host 127.0.0.1 --port 8000 --workers 1
```

- 상태 확인: `GET http://127.0.0.1:8000/internal/health`
- 분석 실행: `POST http://127.0.0.1:8000/internal/analyze`
- 요청·응답 형식: `../docs/PYTHON_EXECUTION_SPEC.md`
- 테스트: `.\.venv\Scripts\python.exe -m unittest server.test_internal_api -v`

## 운동별 연결 상태

| 운동 코드 | 담당 | 상태 |
| --- | --- | --- |
| `PUSHUP` | 차지환 | YOLO 추출·반복 감지·기준 영상 유사도 평가 연결됨 |
| `SQUAT` | 유현호 | 분석기 연결 전. 기존 `squat/` 파일은 변경하지 않음 |
| `PLANK` | 유제훈 | 분석기 연결 전 |

분석기를 추가할 때 `server/analyzers/`에 독립 어댑터를 작성하고 `server/app.py`의 `ANALYZERS` 등록에 연결합니다. 공통 결과는 `score`(0~100) 및 `feedback`(문자열 배열)입니다.

**현재 푸쉬업 점수는 기준 영상과 팔꿈치 각도·가동 범위·몸통 정렬의 유사도 평가**입니다. 의학적으로 검증된 올바른 자세 점수는 아닙니다. 옆모습이 충분히 보이지 않거나 완전한 반복이 없으면 임의 점수를 만들지 않고 분석 실패를 반환합니다.

**미완료:** Spring Boot의 공통 사용자 영상 분석 API(`POST /api/analyses`)와 Python 서버 연결, 분석 작업 DB 저장 및 유현호의 결과 저장 API 연결. Python 서버 자체의 공통 분석은 독립적으로 실행·검증할 수 있습니다. 아래 푸시업 연구 모델 연결은 이 공통 분석 경로와 분리된 별도 기능입니다.

**보안:** 개발 PC에서 `127.0.0.1`에만 바인딩합니다. 영상 경로는 서버가 생성한 로컬 업로드 디렉터리 아래여야 하고, 작업 폴더는 `analysisId`에 맞춰 분리됩니다. 운영망에는 그대로 노출하지 마세요.

## 푸시업 연구 모델 연결

기존 Studio의 XGBoost 모델과 별개인 연구 전용 후보 모델입니다. XGBoost 등록 상태나 결과를 대체하지 않습니다.

- AI 서버 활성화: `MOTIONBOOK_STUDIO_RESEARCH_LAB_ENABLED=1`
- YOLO 가중치 경로: `MOTIONBOOK_POSE_MODEL` (미설정 시 저장소 최상위의 `yolo26n-pose.pt`)
- Spring Boot AI 주소: `MOTIONBOOK_STUDIO_PUSHUP_AI_BASE_URL` (미설정 시 기존 `MOTIONBOOK_AI_BASE_URL` 사용)
- 내부 AI 경로: `GET /internal/studio/pushup/model-status`, `POST /internal/studio/pushup/analyze`
- 프런트엔드 공개 경로는 Spring Boot를 경유: `GET /api/studio/pushup-research/status`, `POST /api/studio/pushup-research/analyze` (multipart 필드 `video`)

운영 배포 시 AI 서버는 공개 인터넷에 직접 노출하지 말고 백엔드와 같은 사설 네트워크에 둡니다. 모델 가중치는 Git에 넣지 않고 배포 볼륨 또는 비공개 파일 저장소에서 `MOTIONBOOK_POSE_MODEL` 경로로 마운트해야 합니다.

이 후보 모델은 109개 기존 영상으로 학습한 영상 단위 연구 모델입니다. 반복별 오류를 판정하지 않으며, 확률은 보정된 신뢰도가 아닙니다. 새 촬영자 검증 및 반복별 오류 라벨 검증이 끝나기 전에는 연구용으로만 사용합니다.

**운영 배포 미완료:** 현재 저장소에는 MotionBook 운영 배포 설정이 없고 연결된 Vercel/Railway 프로젝트도 확인되지 않았습니다. 운영 환경 주소와 비공개 모델 가중치 배치가 정해져야 운영 서버에 연결할 수 있습니다.
