# PLANK 전체 서비스 통합 후보

## 기준과 실행

12월 2일 원격 main `8e148887b4e9a34b99ae9a913640b62dd48e256c`와 #49 HEAD `75c714f5fbf45739c2eb393a6e543ae5e852da0f`를 포함한다. #48 `c5af4ed0c5dd835ec535156de17302d3635c9905`는 최신 main 계보에 이미 있다. 팀원2의 PC에만 있는 변경은 접근 범위 밖이다. Python 설명 코드는 `0b84573391100175919ce33c44dcf4f31cd389b8`의 기존 모듈을 가져와 패키지 import만 바꿨다.

기본 설정은 기존 엔진이다. 수정본을 사용하려면 `ai-server`에서 기존 런타임 문서의 모델·ffprobe·ffmpeg·공유 업로드·내부 인증을 설정하고 아래처럼 실행한다.

```powershell
$env:MOTIONBOOK_PLANK_ENABLED = "1"
$env:MOTIONBOOK_PLANK_RELEASE_PROFILE = "candidate"
$env:MOTIONBOOK_PLANK_APPROVED_SHA256 = "7c0cb4be1457fc5f2954be7ebf4c83beebf9099f80b964037ec83525dff029ab"
python -m uvicorn server.plank_app:app --host 127.0.0.1 --port 8769 --workers 1
```

선택 시 파일별 SHA-256과 전체 승인 지문을 검사하고 Runner가 계산한 지문도 대조한다. 기존 발표 엔진을 보존했으며, 후보에서 달라진 엔진 파일은 검증된 `segmentation.py` 하나다. 과거 결과에 저장된 알고리즘 버전은 계속 유지된다. 복원하려면 진행 중 분석을 정리한 뒤 `baseline` 프로필과 그 승인값 또는 기존 launcher로 다시 실행한다.

최신 재확인의 호스트 포트는 PostgreSQL 56342, Spring 58082, PLANK FastAPI 58770, 공통 FastAPI 58000, React 55174다. Spring의 `MOTIONBOOK_PLANK_BASE_URL`과 `MOTIONBOOK_AI_BASE_URL`을 각각 연결한다. React의 기존 기본 주소는 유지되며 `MOTIONBOOK_VITE_BACKEND`와 `MOTIONBOOK_VITE_AI`로 격리 서버만 지정할 수 있다. 컨테이너를 쓸 때 Spring을 컨테이너 내부 인터페이스에 바인딩하되 호스트 공개 포트는 루프백으로 제한한다. 직접 Java를 컴파일하는 로컬 대체 경로에서는 Maven의 매개변수 정보와 마찬가지로 `javac -parameters`를 적용한다.

## 실행, 저장, 소유권

1. 기존 분석 POST는 `PRECISION / PLANK / OBSERVATION`, `score:null` 및 기존 종결 상태를 반환한다. 분석 ID 확보, BUSY·409 구분, 240초 처리 제한, 자식 프로세스 정리, 종결 결과 원자 저장 및 Spring 복구는 기존 계약을 사용한다.
2. 완료·비교 불가 종결 기록이 발행된 뒤 작은 대기열에서 설명을 생성한다. 분석 ID·종결 결과 해시·엔진 버전·업로드 ID·영상 해시 및 상세 자료를 대조한다. 설명은 `runs/<analysisId>/performance-narrative-v1.json` 한 파일에 원자적으로 저장한다. 기존 결과 행과 종결 JSON은 변경하지 않으며 설명 재생성에서는 영상 모델을 실행하지 않는다.
3. `PENDING`은 준비 중, `ABSENT`는 제공 가능한 종결 파일 없음, `FAILED`는 독립 설명 실패, `RESPONSE_ONLY`는 결과 응답에 근거한 설명, `READY`는 상세 근거 연결 성공이다. 단일 프로세스에서 작업 ID별 중복 생성을 막는다. 재시작 후 저장 설명을 읽고, 파일이 없거나 무효하면 첫 조회부터 다시 만들 수 있다. 변경되지 않은 입력으로 실패한 경우 같은 실패 상태를 유지한다.
4. 기존 아티팩트 API는 종결 결과에 등록된 파일의 허용 목록이다. 설명의 생성 상태와 요약·상세 조회를 여기에 넣으면 종결 등록 및 복구 계약도 바뀐다. 격리 후보에서는 `GET /api/analyses/{analysisId}/plank-narrative?view=summary|detail`로 분리했다. Spring은 기존 `memberResult` 조회로 소유권과 상태를 검사하고, 내부 응답과 DB 결과의 작업 ID·엔진·업로드·영상 해시를 대조한다. 회원 API에서 임의 파일 이름이나 서버 경로를 받지 않는다.
5. React는 기존 보고서 아래에 설명 영역을 두고 summary만 먼저 가져온다. 상세는 사용자가 요청할 때 읽는다. 네 분석 영역에 같은 설명이 필요하면 한 곳에서 본문을 표시하고 다른 곳에서 참조한다. 대표 변화는 일부 관측 구간에서 선택되며 필수 보류와 다음 수행 확인을 유지한다.

## 인계 및 승인 전 확인

- 팀원1은 승인 프로필을 기존 launcher에 연결하는 방법, 읽기·쓰기 마운트, 부가 결과 보존과 운영 다중 인스턴스의 중복 작업 정책을 합의한다. 동일 실행 근거는 공개 등록 CSV의 SHA-256과 내부 자료의 상호 검증을 사용한다. 별도 저장 매체로 옮길 때는 최초 발행 매니페스트와 신뢰 경계를 정해야 한다.
- 팀원2는 후보 조회 경로와 상태명, summary/detail, 대표 변화의 선택 안내와 필수 보류 표시를 검토한다. 관측형 이력과 별도 운동 점수 집계의 기존 동작을 유지한다.
- PLANK 통합이 추가하는 Flyway는 없다. 최신 main의 전문가 재신청 V24는 격리 DB에 적용했다. 공유 계약 확정, 운영 배포, 실제 운동 판단 정확도 및 휴식·재개 타당성은 이 후보 검증과 별개다.

저장 자료로 팀원2용 예제를 재생성할 때는 `python -B docs/plank-full-service/export_frontend_examples.py --help`를 사용한다. Chrome 도구의 `recheck` 모드는 기존 결과를 확인하고, `reapplication` 모드는 별도 테스트 회원·관리자를 이용한다. `MOTIONBOOK_E2E_EVIDENCE_ROOT`로 새 출력 경로를 지정하면 이전 캡처를 보존할 수 있다.
