# MotionBook 모델 파일 위치

## YOLO Pose — 영상 관절 추출

**단일 로컬 경로:** `D:\academy\motionbook\yolo26n-pose.pt`

모든 YOLO 실행 경로(백엔드 영상 등록 분석, FastAPI 푸시업 분석, 스쿼트 정밀 분석, Studio XGBoost 전처리)가 이 파일을 기본값으로 사용합니다. 다른 폴더의 중복 `.pt` 파일은 사용하지 않습니다.

- 백엔드: `backend/src/main/resources/application.properties`의 `motionbook.pose-model`은 **백엔드 작업 폴더 기준** `../yolo26n-pose.pt`입니다.
- AI 영상 관절 추출: `ai-server/analyze_pose.py`에서 저장소 최상위 파일의 절대 경로를 계산합니다. 현재 작업 폴더에 의존하지 않습니다.
- 스쿼트 프로필: `ai-server/prepare_precision_squat.py`에서 저장소 최상위 파일을 사용합니다.
- 스쿼트 추출: `ai-server/squat/extract_pose.py`에서도 동일한 파일을 사용합니다.
- 원한다면 `MOTIONBOOK_POSE_MODEL`로 경로를 덮어쓸 수 있습니다. 이때 **절대 경로**를 권장합니다.

**YOLO 모델 파일은 Git에서 제외**됩니다. 새 PC에서 실행할 때 이 경로에 동일 모델 파일을 준비해야 합니다.

## XGBoost — 운동별 학습 모델

**운동별 모델 등록 위치:**

- `D:\academy\motionbook\ai-server\models\SQUAT\model.json`
- `D:\academy\motionbook\ai-server\models\PUSHUP\model.json`
- `D:\academy\motionbook\ai-server\models\PLANK\model.json`

각 폴더에 `model.json`과 **짝이 되는** `manifest.json`이 있어야 합니다. 후자에는 학습 버전·특징값 규격·운동 종류가 들어갑니다. 모델 등록 폴더는 `MOTIONBOOK_STUDIO_MODEL_DIR`로 변경할 수 있습니다.

현재는 학습된 운동별 XGBoost 모델이 등록되지 않았습니다. 팀원이 검수한 학습 데이터로 `ai-server/train_studio_xgboost.py`를 실행하면, 검증 통과 후 폴더와 파일이 생성됩니다. 학습 절차는 `docs/STUDIO_XGBOOST.md`를 참고하세요.

## 보존 및 정리 원칙

- `motion/`은 이전 Studio 전용 샘플 영상 폴더이므로 제거합니다.
- `backend/uploads/`는 실제 등록 영상·분석 결과가 저장되는 데이터 폴더이므로 삭제하지 않습니다.
- `ai-server/.venv/`, `backend/target/`, `frontend/dist/`는 개발 환경·빌드 생성물입니다. 이번 소스 정리에서 삭제하지 않습니다.
