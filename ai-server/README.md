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

**미완료:** Spring Boot의 사용자 영상 분석 API(`POST /api/analyses`)와 Python 서버 연결, 분석 작업 DB 저장 및 유현호의 결과 저장 API 연결. Python 서버 자체의 분석은 독립적으로 실행·검증할 수 있습니다.

**보안:** 개발 PC에서 `127.0.0.1`에만 바인딩합니다. 영상 경로는 서버가 생성한 로컬 업로드 디렉터리 아래여야 하고, 작업 폴더는 `analysisId`에 맞춰 분리됩니다. 운영망에는 그대로 노출하지 마세요.
