# MotionBook — 푸시업 자세 8종 검사 구현·검증 작업 로그

기록일: 2026-11-23 (KST)
대상: `D:\academy\motionbook`
범위: 푸시업 2D 자세 분석, 사용자 교정 리포트, 복수 오류 동시 표시, 회귀 테스트

## 1. 구현 범위

**8가지 오류 유형의 독립 검사 및 교정 문구를 엔진·화면에 연결했습니다.**
"구현"은 검사 코드와 리포트 연결을 의미하며, 모든 촬영자에 대한 정확도 검증을 의미하지 않습니다.

| 번호 | 오류 유형 | 내부 코드 | 사용자 교정 문구 | 검증 범위 |
|---|---|---|---|---|
| 1 | 엉덩이 아래로 처짐 | HIP_LOW_SUSPECTED | 엉덩이를 조금 들어주세요. | 기존 실제 사용자 영상 검증 |
| 2 | 엉덩이 과도하게 높음 | HIP_HIGH_SUSPECTED | 엉덩이를 조금 낮춰주세요. | 기존 검수 영상 006, 014에서 후보 감지 |
| 3 | 하강 깊이 부족 | SHALLOW_DEPTH_SUSPECTED | 상체를 조금 더 내려주세요. | 기존 실제 사용자 영상 검증 |
| 4 | 팔꿈치 과도하게 벌어짐 | ELBOW_FLARE_SUSPECTED | 팔꿈치를 몸통 쪽으로 조금 모아주세요. | 020 정면 검수 영상의 극단적 사례 |
| 5 | 팔꿈치 과도 밀착 | ELBOW_TUCKED_SUSPECTED | 팔꿈치를 몸통에서 조금 떨어뜨리고 손 위치를 조정해 주세요. | 002 대각 검수 영상의 매우 뚜렷한 후보 |
| 6 | 하체만 움직임 | LOWER_BODY_ONLY_SUSPECTED | 상체와 골반을 함께 움직여 주세요. | 합성 움직임 시험; 실제 양성 영상 미확보 |
| 7 | 좌우 팔 비대칭 | ARM_ASYMMETRY_SUSPECTED | 두 팔을 비슷한 깊이로 굽혀 주세요. | 합성 심한 비대칭 시험; 실제 양성 영상 미확보 |
| 8 | 머리·목 정렬 불량 | HEAD_ALIGNMENT_SUSPECTED | 고개를 몸통과 나란히 유지해 주세요. | 021 대각 검수 영상의 머리 전방 위치 후보 |

**별도 운동 방식:** 무릎을 대는 푸시업은 `UNSUPPORTED_VARIANT`으로 분리하여 일반 푸시업 8종의 교정 판정을 보류합니다. 무릎 푸시업 자체가 '오류'라는 의미가 아닙니다.

## 2. 구현 상세

- 엔진: `ai-server/server/routers/studio_pushup_engine.py`에서 각 동작 특성을 모두 검사합니다.
- 결합: `ai-server/server/pushup_feedback.py`에 8종을 독립적으로 모으는 `coachingItems` 구조를 적용했습니다. 영상 하나에서 오류가 여러 개 감지되면 모두 보냅니다.
- 신규 검사기: `research_elbow_tuck.py`, `research_lower_body_only.py`, `research_arm_asymmetry.py`, `research_head_alignment.py`.
- 기존 검사기: `research_hip_alignment.py`, `research_hip_high.py`, `research_shallow_depth.py`, `research_elbow_flare.py`.
- 사용자 UI: `frontend/src/pages/StudioEngineReport.jsx`에 8종 코드를 표시하도록 연결하고, `frontend/src/services/studioEngineReport.js`에서 해당 결과의 저장·복원 유효성을 검증합니다.
- 관절을 확인하지 못하면 해당 유형은 교정 메시지를 출력하지 않습니다. 확인되지 않은 오류를 실제 오류로 만들어 내지 않습니다.
- 기존 이진 정상/오류 모델의 109개 학습 데이터·가중치 및 원본 영상은 보존했습니다.
- 아직 **반복 횟수별 오류의 정확한 발생 시간, 3차원 동작, 관절별 검증된 정확도**는 구현되지 않았습니다. 단일 `coaching` 필드는 구버전 호환용으로 유지됩니다.

## 3. 영상 근거와 해석 주의

연구 자료 `C:\Users\M\Downloads\push_up\push_up\pose-10fps`의 기존 136개 영상을 새 검사기와 대조했습니다.

- **팔꿈치 밀착:** `bad/subject_002_push_up_bad_diagonal.mp4` 한 건에 감지. 손목이 몸통 아래쪽에 치우친 상태와 팔꿈치 위치를 함께 근거로 사용합니다. 같은 사람의 명목상 정상 대각 영상은 감지하지 않았습니다. '갈비뼈에 실제로 닿았다'는 물리 접촉 검증이 아닙니다.
- **머리·목 정렬:** `good/subject_021_push_up_good_diagonal.mp4`는 폴더명은 good이지만 기존 사람 검수 메모에 `head_only_or_leading` 후보가 명시되어 있습니다. 정면/대각 촬영과 얼굴 관절의 상태에 따라 신호가 달라질 수 있으므로 실사용 정확도 주장 금지.
- **좌우 팔 비대칭:** 006/015 오류 정면 사례는 각도차가 관측되지만, 명목상 good 영상 013/016에서도 비슷하거나 더 큰 2D 각도차가 나옵니다. 따라서 **심한 비대칭만** 제한적으로 검출하도록 매우 높은 조건을 적용했습니다. 기존 136개 영상 중 사람 검수로 확정한 양성은 없습니다.
- **하체만 움직임:** 004와 009 등 사람 검수 메모와 어깨·골반 위치 진폭/위상 비교가 명확히 일치하지 않았습니다. 손발이 고정되고 어깨 움직임은 작지만 골반 움직임만 매우 큰 극단적 조건으로 제한했습니다. 기존 136개 중 확인된 자동 양성은 없습니다.
- 과거 영상은 **같은 연구 자료로 조건을 탐색한 표본**입니다. 검수된 후보의 일치나 'good 폴더 0건 검출'을 독립 정확도/오탐률로 해석하지 않습니다.

## 4. 테스트와 증거

- 자동 테스트: `ai-server/server/test_studio_remaining_forms.py` (신규 8종 연결·팔꿈치 밀착 검수·합성 자세 양성 및 음성·무릎 분리).
- 기존 테스트: `test_studio_elbow_flare.py`, `test_studio_hip_high.py`, `test_studio_multi_feedback.py`, `test_studio_hip_alignment.py`, `test_studio_shallow_depth.py`, `test_studio_pushup_engine.py`, `test_studio_model.py`.
- 8종 구현 직후 회귀: **AI 50개 PASS, 프론트 10개 PASS, Vite 8.3.5 빌드 PASS**.
- 실제 파일 002 대각 H264 변환본 `STUDIO_LIVE_TEST_20261123/elbow-tucked-002-review.mp4` (원본 보존) → 로컬 API 업로드 HTTP 200, `ELBOW_TUCKED_SUSPECTED` 1개 출력. 실영상 검증 근거 파일 `elbow-tucked-002-review.mp4.api.json`.
- 증빙 파일은 `STUDIO_LIVE_TEST_20261123` 폴더 아래 저장하며 합성 시험과 실제 영상 시험을 파일명과 주석으로 구분합니다.

## 5. 남은 정확도 위험

기능 연결은 8종이지만 실제 양성 영상이 없는 **하체만 움직임과 심한 좌우 비대칭은 아직 오탐/미탐 성능을 검증하지 못했습니다.** 다른 6종도 독립 촬영자 및 다양한 조명·시점에서 일반화 검증을 하지 않았습니다. 2D 평면의 손목/팔꿈치 관계는 실제 팔꿈치–갈비뼈 접촉이나 머리만 움직이는 원인을 확증하지 않습니다.

다음 품질 단계는 각 오류 유형에 대해 실제 신규 촬영자/시점의 **사람이 확인한 양성·음성 영상을 별도로 마련**하고 오류별 재현율과 오탐을 측정하는 것입니다. 이는 현재 작업의 정확도 승인 조건이지, 구현한 코드를 감추기 위한 이유가 아닙니다.

## 6. 작업 원칙 및 기록 위치

- 실제 사용자 영상과 109개 학습 모델을 교정 라벨이나 학습 정답으로 허위 전용하지 않았습니다.
- 기존 앱/라우팅/테스트를 보호하며 관련 파일만 수정했습니다.
- 추가 탐색 스크립트는 연구용으로 별도 보관하고 일반 서비스에 불필요한 개발 지표는 노출하지 않습니다.
- 원본 연구 기록: `C:\Users\M\Downloads\push_up\push_up\error-label-research-20261120\RESEARCH_JOURNAL.md` (append-only).
- 이번 사용자용 개발 로그: `D:\academy\motionbook\docs\PUSHUP_8_FORM_ENGINE_WORKLOG_2026-11-23.md`.

## 7. 최종 실행 결과 (2026-11-23 추가 기록)

앞의 'AI 50개' 수치는 최종 보강 전 중간 검증 결과입니다. 머리 정렬 검수 영상에 대한 회귀 시험을 추가한 **최종 결과는 AI 테스트 51개 통과, 프론트엔드 테스트 10개 통과**입니다.

**검증 완료**
- 8종 교정 유형의 독립 판정 코드, 복수 오류 누적, UI 코드 허용 목록, 무릎 지지 변형 분리: 구현 완료.
- AI 51개 테스트 PASS / 화면 10개 PASS / Vite 빌드 PASS / 변경 사항 검사 PASS.
- 화면 코드 검사: **오류 0개**, 경고 3개. 경고는 기존 공통 헤더 컴포넌트에 있으며 이번에 도입된 분석 화면의 사용하지 않는 변수 경고는 수정 완료.
- 실제 검수 002 대각 영상: `ELBOW_TUCKED_SUSPECTED` HTTP 200, `studio-elbow-tucked-browser-result.json`에서 영상 업로드·리포트 이동·교정 메시지 표시·리로드 PASS.
- 실제 검수 021 대각 영상: 머리 전방 정렬 신호 `HEAD_ALIGNMENT_SUSPECTED` HTTP 200, `studio-head-forward-browser-result.json`에서 동일한 브라우저 경로 PASS. `head-forward-021-final-api.json` 증빙.
- 원본 136개 관절 자료에서 새 검사기 4종 전체 대조: 팔꿈치 밀착은 002 대각 오류 영상 1개, 머리 정렬은 기존 사람 메모가 존재하는 021 대각 영상 1개. 하체만 움직임 및 심한 좌우 비대칭은 같은 자료에서 0개 탐지. 이 **0개는 정확도를 의미하지 않으며 미검증 상태**입니다.
- 실제 사용자 3개 영상과 기존 연구 오류 2개를 총 5회 재업로드, 모두 기존 판정 유지:
  - 11:59:56 영상 → SHALLOW_DEPTH_SUSPECTED
  - 11:20:04 영상 → HIP_LOW_SUSPECTED
  - 10:44:32 영상 → UNSUPPORTED_VARIANT, 일반 교정 0개
  - 006 검수 영상 → HIP_HIGH_SUSPECTED
  - 020 검수 영상 → ELBOW_FLARE_SUSPECTED
  - 결과 JSON `STUDIO_LIVE_TEST_20261123/eight-final-{115956,112004,104432,hip006,flare020}.json`.
- **8개 카드 동시 표시** 합성 UI 스트레스 시험 PASS, `studio-eight-cues-synthetic-result.json`과 `studio-eight-cues-synthetic-proof.png`. 한 사람의 영상에서 8가지 오류가 동시 발생한다는 의미가 아니며 단지 목록 표시 시험입니다.

**발견된 제한**
- 머리 정렬은 021 영상 원본과 압축 재인코딩 영상 사이에서 계산값이 달라졌습니다. 내부 머리 전방 위치 임계값을 보수적인 한계 범위 내에서 조정하고 재실행에 성공했지만, **압축/해상도에 따른 불안정성**이 확인됐습니다. 제3자 신규 영상에서 정확도를 검증하기 전까지 '검증된 자세 오류'로 과장하지 않습니다.
- 심한 좌우 비대칭과 하체만 움직임은 합성 양성·음성 동작 시험은 통과하지만 사람이 확정한 해당 실제 양성 영상은 확보하지 못했습니다. 따라서 기술적 검사 연결은 완료, 실사용 품질 승인은 미완료입니다.
- 오차·미탐 평가용 독립 촬영자, 시간 구간별 사람 정답, 카메라별 검증이 아직 없습니다. 객관적 정확도 수치나 구현 완료=성능 보장 주장을 하지 않습니다.

**변경 범위**: 기존 모델과 모든 원본 영상 보존. 신규 오류 탐지 4개 모듈, 엔진 연결, 복수 결과 조합, 소비자용 리포트 허용 코드 추가, 검증 테스트 추가. 별도 연구용 임시 스크립트는 서비스 코드에서 제거하거나 연구 증거 폴더로 옮기며, 실험 영상은 원본이 아닌 복사본만 사용했습니다.

## 2026-11-26 통합 및 실행 경로

- 기존 운영 Studio(`/studio`)와 기존 Report(`/report`)는 유지한다.
- 푸시업 연구 화면은 `/studio/pushup-lab`, 결과 화면은 `/studio/pushup-report?studioRun=<id>`에서만 제공한다.
- AI 서버의 `/studio-engine` 라우터는 `MOTIONBOOK_STUDIO_RESEARCH_LAB_ENABLED=1`일 때만 등록한다. 로컬 `run-dev.ps1`의 AI 실행 항목에서만 이 값을 설정한다.
- 모델 준비 상태는 kinematic8 후보 JSON과 저장소 루트의 `yolo26n-pose.pt`가 모두 있을 때만 READY로 표시한다. 가중치 파일은 크기 때문에 Git에 포함하지 않는다.
- 연구 데이터는 Git에 포함하지 않는다. 데이터 기반 Python 테스트는 `MOTIONBOOK_RESEARCH_DATA_DIR`가 지정된 경우에만 실행하고, 미설정 환경에서는 해당 테스트를 건너뛴다.
- 연구 데이터 경로 예시: `MOTIONBOOK_RESEARCH_DATA_DIR=C:\research\push_up\push_up`
- 실행 환경 변수 예시: `MOTIONBOOK_STUDIO_RESEARCH_LAB_ENABLED=1`
- 결과는 연구용 영상 단위 판정이며, 반복별 오류 진단이나 임상·전문가 수준의 검증 결과로 표현하지 않는다.

## 2026-11-30 Studio 운동 선택 연동

- 푸시업 연구 모델은 별도 `/studio/pushup-lab` 화면이 아니라 기존 `/studio`의 운동 선택 버튼에서 진입한다.
- 개발 환경에서 푸시업 버튼을 누르면 기존 XGBoost 분석 입력 영역 대신 `YOLO26n + kinematic8` 모델 상태와 푸시업 영상 입력 영역을 표시한다.
- 푸시업 패널이 실제 선택된 경우에만 `/studio-engine/model-status`를 호출한다. 다른 운동을 선택하면 기존 XGBoost 흐름을 유지한다.
- 이전 `/studio/pushup-lab` 주소는 `/studio`로 이동시키며, 푸시업 분석 결과 화면 `/studio/pushup-report`는 유지한다.
- YOLO 가중치와 kinematic8 모델 파일은 저장소에 존재하는 것을 확인했다. 모델 준비 상태 확인 후 실제 YOLO 추론은 영상 분석 요청에서 수행한다.
