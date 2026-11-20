# MotionBook 푸시업 연구 모델 v2 — 서비스와 분리

## 변경 내용
- 실제 서비스 분석기(pushup.py, analyze_pose.py)는 변경하지 않았습니다.
- features.py: 17개 관절로 자세 특징 48개 생성. 영상 길이, FPS, 관절 인식률, 촬영각도 표시를 분류 모델에 입력하지 않습니다.
- experiment.py: 원본 136개, 촬영자 ID 24개로 촬영자 분리 5개 그룹 비교. Kaggle 제외.
- workflow.py: 새 영상 등록/중복 확인/사람 검수/관절 추출/독립 평가.
- intake.py: 영상 해시 중복 방지, 검수 전 라벨 자동 생성 금지.
- test_workflow.py: 메타데이터 불변성, 학습-평가 분리, 중복, 라이선스 데이터 격리 등을 확인.

## 성능 비교 (검증은 같은 과거 136개에서 반복 수행됨)
- 기존 66개 특징: 정확도 72.06%, 정상 판별률 36.00%, 교정 필요 판별률 93.02%.
- 새 geometry-only 48개 특징: 정확도 62.50%, 정상 판별률 0%, 교정 필요 판별률 98.84%.
- 새 모델은 성능 목표 미달이므로 배포하지 않았습니다.

## 별도 수집 자료
HSiPu2: https://github.com/mindayao/HSiPu2
- 정상/비정상 푸시업 10프레임 관절 시퀀스 2,853개가 ZIP에 들어 있습니다. MP4 영상은 들어 있지 않습니다.
- 원본 출처 키는 fwcce1 / fwcce2 / fwcz2 세 가지이므로 서로 다른 사람이 2,853명이라는 뜻은 아닙니다.
- 저장소는 Apache-2.0을 표시하지만 이미지 유래 데이터의 상업적 권리는 별도 확인 필요. 자동 학습에서 제외합니다.

PushUpBench: https://huggingface.co/datasets/anonymousatom/pushupbench
- 실제 MP4 3개 다운로드/재생 확인: box push-ups, knee push-ups, push up toe tap.
- 정상/비정상 자세 정답이 없는 변형 운동이므로 상용 푸시업 자세 모델 학습/정확도 테스트에서 제외합니다.
- 저장소의 라이선스 표시는 CC BY 4.0, 개별 원본 촬영권리는 따로 검증해야 합니다.
- 이전 Kaggle CC BY-NC-SA 4.0 영상 100개는 상용 사용 후보에서 제외합니다.

## 새 영상이 들어왔을 때
1. 새 표준 푸시업 영상을 폴더 C:\Users\M\Downloads\push_up\push_up\incoming-new-videos 에 넣습니다.
2. RUN-NEW-VIDEO-CHECK.cmd 를 더블클릭합니다. 영상 확인, 중복 등록 방지, 이미 검수된 영상의 관절 추출과 독립 평가를 실행합니다.
3. 새 영상의 정상/교정 필요 라벨은 사람이 검수해 명시적으로 등록해야 합니다. 검수 전에는 모두 판정 보류합니다.
4. 검수 명령은 PowerShell에서 다음 형식을 사용합니다.
   D:\academy\motionbook\ai-server\.venv\Scripts\python.exe D:\academy\motionbook\ai-server\research\pushup_v2\workflow.py review --id local:파일해시앞16자 --subject new-person-01 --view side --label allow --reviewer human-reviewer
   라벨: allow = 정상, correct = 교정 필요. 촬영자가 같으면 다른 각도에도 동일한 subject를 사용하십시오.
5. 다시 RUN-NEW-VIDEO-CHECK.cmd 를 실행하면 검수된 영상이 실험 모델의 별도 평가에 들어갑니다. 학습 데이터에는 절대 추가하지 않습니다.

## 실행 명령
Python: D:\academy\motionbook\ai-server\.venv\Scripts\python.exe
테스트: python test_workflow.py
모델 비교: python experiment.py
외부 영상 평가: python workflow.py evaluate --extract-missing

## 실제 파일 위치
- 프로젝트 소스: D:\academy\motionbook\ai-server\research\pushup_v2
- 수집 자료: C:\Users\M\Downloads\push_up\push_up\external-candidates
- 연구 모델과 비교: C:\Users\M\Downloads\push_up\push_up\geometry-v2
- 새 영상 등록 장부: C:\Users\M\Downloads\push_up\push_up\external-candidates\new-pushup-video-inbox.jsonl

## 제한
- 새 모델은 배포 금지입니다. 새 사람의 독립된 정상/교정 필요 표본 5명 이상이 확보되어야 본격 검증할 수 있습니다.
- 실제 촬영자의 동일성 및 비디오 사용 권한을 확인해야 합니다.
- 검수되지 않은 영상에 AI가 추정한 라벨을 정답처럼 사용하지 않습니다.
