# MotionBook 모델 파일 위치

## YOLO Pose — 모든 운동에 공통 사용
최상위 폴더의 `D:\academy\motionbook\yolo26n-pose.pt`를 단일 기준 경로로 사용합니다.

- 전문가 영상 준비, 푸시업 및 스쿼트 정밀 분석, XGBoost Studio의 관절 추출이 이 파일을 사용합니다.
- 위치를 바꾸려면 `MOTIONBOOK_POSE_MODEL` 환경변수 또는 백엔드 `motionbook.pose-model` 설정을 사용합니다.
- YOLO 가중치는 Git에 포함하지 않습니다. 팀원별 개발환경에 별도 준비해야 합니다.

## XGBoost — 운동별 학습 결과
학습 프로그램 `ai-server/train_studio_xgboost.py`가 다음 파일을 생성합니다.

```text
ai-server/models/
├── SQUAT/
│   ├── model.json
│   └── manifest.json
├── PUSHUP/
│   ├── model.json
│   └── manifest.json
└── PLANK/
    ├── model.json
    └── manifest.json
```

- `model.json`: XGBoost 학습된 결정트리 모델
- `manifest.json`: 버전, 운동 종류, 입력 특징, 분류 라벨, 촬영 방향 등의 정보
- 각 운동 모델이 등록되지 않았다면 `/studio`에서는 해당 분석이 비활성화됩니다.
- 모델 저장 루트는 `MOTIONBOOK_STUDIO_MODEL_DIR`로 변경할 수 있습니다.
- 팀원별 공통 데이터 형식 및 학습 명령: `docs/STUDIO_XGBOOST.md`

**참고:** 지금은 실제 학습된 세 종목 모델이 없습니다. 폴더 안의 `.gitkeep` 파일은 빈 폴더를 버전 관리하기 위한 표시일 뿐 실제 모델이 아닙니다.
