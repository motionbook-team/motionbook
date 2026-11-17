# MotionBook Studio — XGBoost 기술 시연

## 유지하는 서비스
- 기존 전문가 영상 ↔ 사용자 영상 비교 서비스, 규칙 기반 정밀 분석, Gemini/RAG 운동 분류는 수정하지 않습니다.
- `/studio`만 독립된 자체 학습 AI 시연으로 전환합니다.
- XGBoost 학습 파일이 없으면 해당 운동의 분석 버튼은 비활성화됩니다. 점수나 판정을 만들어 내지 않습니다.

## 현재 분석 경로
1. React `/studio`: 운동 선택, XGBoost 모델 상태, 영상 업로드/촬영.
2. `POST /api/studio/model-analyses`: 학습 모델 준비 여부 확인, 영상 저장.
3. Spring Boot: 기존 `analysis_jobs`에 `MODEL_INFERENCE` 유형으로 작업 기록.
4. FastAPI `/internal/analyze/model`: YOLO COCO-17 관절 좌표를 10fps로 추출.
5. 동일한 `pose-summary-v1` 특징 66개를 XGBoost에 입력.
6. 모델이 출력한 정상/오류 자세 분류, 예측 확률, 모델 버전을 별도 테이블에 저장.
7. `/report?analysisId=...`에서 **분류 결과**를 표시. 정확도 100점 점수는 제공하지 않습니다.

## 운동별 학습 데이터 준비

영상마다 **검수된 자세 라벨**과 **촬영자 식별 키**를 기록합니다. 같은 사람의 영상은 학습/검증/테스트에 중복되면 안 됩니다.

영상에서 관절 JSON을 추출합니다. 아래는 스쿼트 한 영상의 예입니다.

```powershell
cd D:\academy\motionbook\ai-server
.\.venv\Scripts\python.exe analyze_pose.py --input D:\data\squat01.mp4 --output D:\data\squat01-pose.json --sample-fps 10
```

그다음 `dataset.jsonl`에 영상당 한 줄씩 작성합니다.

```json
{"posePath":"D:/data/squat01-pose.json","exerciseId":"SQUAT","label":"NORMAL","subjectId":"person-01","cameraView":"SIDE","reviewed":true,"sourceKind":"EXPERT"}
```

지원 운동은 `SQUAT`, `PUSHUP`, `PLANK`입니다. 해당 운동마다 라벨 체계를 팀에서 합의해야 합니다.

- `reviewed`: 실제 자세 라벨 검수 여부. `true`가 아니면 학습 불가
- `subjectId`: 같은 촬영자를 같은 값으로 기록해 데이터 누출 방지
- `cameraView`: `SIDE` 또는 `FRONT`. 모델 하나에서는 촬영 방향 통일
- `sourceKind`: `EXPERT` 또는 `CONSENTED_USER`
- 동의받은 사용자 영상은 `consentRecorded: true` 추가
- RAG의 운동 종류 분류만으로 자세 정상/오류 정답이 확정되는 것은 아닙니다.

## XGBoost 학습 및 등록

```powershell
cd D:\academy\motionbook\ai-server
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe train_studio_xgboost.py --exercise SQUAT --view SIDE --dataset D:\data\dataset.jsonl --version squat-v1
```

학습 데이터의 샘플 수·자세별 개수·촬영자 수에 임의의 고정 최소치를 두지 않습니다. 다만 학습·검증·테스트를 서로 다른 촬영자로 분리하려면 각 집합에 촬영자가 있어야 하며, 모든 자세 분류가 각 집합에 포함되어야 합니다. 기본 모델 공개 기준은 테스트 **Macro F1 0.80 이상**, 각 자세 **재현율 0.75 이상**이며, 이 수치는 프로젝트 초기 목표로서 XGBoost의 필수 기준이 아닙니다.

검증을 통과하면 `ai-server/models/SQUAT/model.json`과 `manifest.json`을 생성합니다. 푸시업/플랭크도 같은 방식입니다. 모델 파일은 소스 코드와 별도로 백업·관리하세요.

## 서비스 접점
- `GET /api/studio/models`: 운동별 등록된 XGBoost 모델 상태
- `POST /api/studio/model-analyses`: 사용자 영상 단독 분석 요청
- 기존 `GET /api/analyses/{analysisId}/status` 및 `/result`: 공통 조회
- 신규 분석 유형: `MODEL_INFERENCE`, 별도 결과 저장: `motionbook_model_results`

## 향후 RAG 데이터 축적

`motion_training_samples` 테이블은 운동 분류가 확정된 원본 참조영상이나 동의된 사용자 영상과 관절 특징, 검수 자세 라벨을 연결할 수 있도록 준비한 **데이터 관리 기반**입니다. 현재 RAG 벡터를 XGBoost에 직접 넣는 구조가 아니며, 영상 자동 수집/검수/재학습 기능은 아직 구현하지 않았습니다.

## 현재 제약
- 현재 모델은 영상 **전체의 자세 유형 하나**를 분류합니다. 반복별 판정이나 정확도 점수는 향후 개발 항목입니다.
- 실제 검수된 정상/오류 영상이 등록되기 전에는 `/studio`에서 결과를 만들지 않습니다.
- 신규 DB 마이그레이션 `V12`를 적용하려면 백엔드를 재기동해야 합니다.
