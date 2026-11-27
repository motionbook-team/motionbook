# 담당 범위 보안·접근 제어 수정 구현 설계

- 작성일: 2026-11-24
- 기준 저장소: D:\academy\motionbook
- 기준 브랜치: main
- 기준 커밋: 4eb09cb
- 최초 작성 시 기준 상태: main 작업 폴더 clean
- 2차 점검 시 상태: main 작업 폴더에 AI 서버·프런트엔드·테스트·자료 파일의 미커밋 변경 다수 확인
- 문서 성격: 구현 설계. 소스 코드와 브랜치는 변경하지 않음.

## 1. 목적

사용자 영상과 분석 결과가 업로드한 본인에게만 노출되도록 하고, 익명 시연 기능은 시연을 시작한 브라우저에서만 결과를 확인할 수 있도록 보완한다. 전문가 영상 분류 상태는 현재 로그인한 회원에게 기존 ExpertActivityAccess와 일치하는 권한 정책을 적용해 반환한다. 영상 판매 등급이 DB에 정확히 저장되도록 함께 보완한다.

## 2. 작업 범위

포함:
- 사용자 운동 영상 업로드 및 원본 재생
- 공통 비교·정밀 분석 결과와 상세 정보 조회
- 익명 AI Studio 시연 업로드·상태·결과 조회
- 전문가 본인 영상의 분류 상태 조회
- 전문가 영상의 무료/개별 판매/패키지 접근 등급 저장

제외:
- 회원가입·로그인 자체의 구조 변경
- 결제 승인·환불 및 패키지 구매 정책 변경
- YOLO 자세 추출·모델 학습 알고리즘 변경
- 다른 담당자의 홈·운동 라이브러리 화면 개편

## 3. 현재 확인된 문제

| 구분 | 현재 main의 상태 | 필요한 수정 |
|---|---|---|
| 분석 결과 조회 | 분석 번호만으로 결과 조회 가능 | 로그인 회원과 분석 소유자 대조 |
| 비교 상세 조회 | 분석 소유자 확인 없이 상세 파일 조회 | 본인 소유의 공통 비교 분석만 허용 |
| Studio 상태 조회 | 시연 분석 종류만 구분하고 브라우저 소유권은 확인하지 않음 | 시연을 시작한 세션인지 확인 |
| Studio 화면 상태 확인 | 일반 분석 상태 API를 호출 | Studio 전용 상태 API로 변경 |
| 원본 영상 재생 | 로그인 및 소유자 확인 없음 | 본인 분석에 연결된 원본만 재생 |
| 구형 단독 업로드 | 로그인 없이 파일과 DB 기록 생성 | 사용처 확인 후 폐기 또는 소유자 저장 방식 추가 |
| 전문가 분류 상태 | 요청의 expertId 값을 기준으로 조회 | 기존 ExpertActivityAccess 정책과 로그인 회원 ID로 본인 자료만 조회 |
| 영상 판매 등급 | 신규 INSERT에서 access_mode 누락 | 신규 등록·레거시 이관에 등급을 저장하고 일반 수정 시 기존 패키지 등급 보존 |

## 4. 수정 후 권한 기준

1. 일반 분석: 로그인 회원 ID와 analysis_jobs.user_id가 일치해야 한다.
2. 일반 분석 결과: 본인 소유이며 분석 상태가 COMPLETED인 경우에만 반환한다.
3. 비교 상세: 본인 소유의 COMMON_COMPARISON 분석에 한해 반환한다.
4. Studio 시연: 업로드를 시작한 브라우저 세션에 분석 ID를 연결한다. 다른 브라우저나 세션에서는 같은 분석 ID로 조회할 수 없다.
5. 전문가 분류 상태: 로그인 회원에게 기존 ExpertActivityAccess 정책을 적용하고, 본인 소유 영상의 분류 상태만 반환한다.
6. 영상 판매 등급: 신규 등록과 레거시 이관 INSERT에 accessMode를 저장하고, 일반 수정에서는 기존 패키지 등급을 보존한다.

## 5. 구현 설계

### 5.1 기존 수정 브랜치 재사용

현재 main보다 5개 커밋 앞선 다음 브랜치를 통합 후보로 사용한다.

- feature/expert-classification-status-ownership-20261124
- 71481f5: 분석 결과·상세 조회를 소유자 기준으로 제한하고 Studio 결과 세션 연결
- d60ada2: Studio 상태 조회를 세션으로 제한하고 영상 접근 등급 저장 보완
- 1e80836: 공통 비교·정밀 분석의 회원 ID 저장 테스트 추가
- ac91b2a: 원본 업로드 영상 재생을 분석 소유자로 제한
- f76e48c: 전문가 분류 상태를 활성 전문가 본인에게 제한

이 브랜치는 main 기준 5개 커밋 앞서 있으며 작업 폴더가 clean인 것을 확인했다. 해당 커밋은 통합 후보이지, 이번 조사에서 테스트 통과를 확인한 것은 아니다. 통합 전후 테스트를 다시 실행한다.

### 5.2 분석 결과와 비교 상세 보호

대상:
- GET /api/analyses/{analysisId}/result
- GET /api/analyses/{analysisId}/details

구현:
- 조회 로직을 AnalysisReportService로 모은다.
- 일반 결과는 analysis_jobs에서 analysisId, 현재 회원 ID, 허용된 분석 종류를 함께 확인한다.
- 결과가 COMPLETED가 아니면 기존 처리 상태에 맞춰 충돌 응답을 반환한다.
- 소유자가 아니거나 존재하지 않는 분석은 404로 통일해 분석 ID 추측을 어렵게 한다.
- 비교 상세는 COMMON_COMPARISON만 허용한다. 정밀 분석 결과와 상세 파일 경로를 혼용하지 않는다.
- 응답에 Cache-Control: no-store를 적용한다.

### 5.3 익명 Studio 시연 보호

Studio는 현재 코드 설명대로 비로그인 시연을 유지한다. 일반 회원 분석과 같은 권한 규칙을 억지로 적용하지 않는다.

구현:
1. POST /api/studio/model-analyses 성공 시 서버가 현재 브라우저 세션에 analysisId 접근 권한을 기록한다.
2. GET /api/studio/model-analyses/{analysisId}/status는 같은 세션에 권한 기록이 있을 때만 처리한다.
3. 상태 조회 시에도 analysis_mode=MODEL_INFERENCE 및 user_id IS NULL 조건을 유지한다.
4. 결과 조회는 Studio 세션 권한을 먼저 확인하고, 그 외에는 로그인 회원의 소유권 검사를 거친다.
5. StudioPage의 상태 확인 호출을 analysisApi.status에서 studioModelApi.status로 변경한다. 결과 조회는 기존 공용 result 경로를 유지한다.
6. Studio 시연 결과에도 no-store를 적용한다.

세션이 만료되거나 다른 브라우저에서 접속하면 기존 시연 결과를 열 수 없다. 이 경우 새 시연을 시작하는 방식으로 처리한다. 여러 기기에서 결과를 이어 보는 기능은 이번 범위에 넣지 않는다.

### 5.4 사용자 원본 영상 재생 및 구형 업로드

원본 재생은 로그인 회원 ID와 업로드에 연결된 analysis_jobs.user_id를 대조한다. 허용 분석 종류는 COMMON_COMPARISON과 PRECISION으로 제한하고, 같은 업로드에 다른 회원 또는 소유자 없는 분석이 섞여 있으면 거부한다. 분석 종류에 따라 common 또는 precision 저장 폴더를 선택한다. 응답은 no-store로 반환하며 Range 재생도 유지한다.

구형 POST /api/uploads는 현재 프런트엔드에서 호출하는 곳을 찾지 못했다. 다만 외부 사용처는 저장소 검색만으로 확인할 수 없다. 기본안은 해당 경로를 폐기하거나 410 응답으로 종료하고, 정식 분석 업로드 경로만 남기는 것이다. 외부 사용처가 확인되면 폐기하지 말고 user_video_uploads에 업로더 ID를 저장하는 마이그레이션을 별도로 설계한다. 소유자 없는 단독 업로드를 계속 허용하지 않는다.

### 5.5 전문가 분류 상태 조회

대상:
- GET /api/experts/me/reference-classification-status

구현:
- expertId 쿼리 파라미터를 제거한다.
- CurrentMember와 기존 ExpertActivityAccess 정책을 재사용한다.
- 현재 정책은 EXPERT/ADMIN 역할을 허용하고, USER 역할은 expert_qualifications.status=ACTIVE일 때 허용한다.
- 분류 결과는 현재 로그인 회원 ID와 expertId가 일치하는 영상만 반환한다.
- ACTIVE 자격이 기존 EXPERT/ADMIN 역할보다 우선해야 한다는 정책으로 바꾸려면 이 API만 별도로 강화하지 말고 ExpertActivityAccess와 전문가 관리 API 전체의 정책을 함께 변경한다.
- 프런트엔드 references.js도 이 요청에 expertId를 전달하지 않도록 맞춘다.

관리자 분류 API는 기존 AdminReviewAccess 검사를 유지한다. 이번 수정에서 관리자 권한 체계를 새로 만들지 않는다.

### 5.6 영상 접근 등급 저장

대상:
- VideoCatalog.save()의 INSERT 및 ON CONFLICT UPDATE
- VideoCatalog.importLegacyData()의 초기 데이터 INSERT

구현:
- ReferenceVideo의 accessMode 값을 신규 INSERT 컬럼과 파라미터에 포함한다.
- 일반 수정용 ON CONFLICT UPDATE에서는 access_mode를 덮어쓰지 않는다. 현재 패키지 접근 등급을 보존해야 하며, 판매 등급 변경은 CommerceService의 판매 설정 기능이 담당한다.
- 레거시 데이터 이관 시에도 가격과 기존 정책에 따라 산출된 accessMode를 명시적으로 저장한다.
- 유료 개별 판매 영상이 DB 기본값 FREE로 남지 않는지 검증한다.
- 기존 V14 기본값은 다른 생성 경로에서 누락이 재발할 수 있으므로, 모든 reference_videos INSERT 경로를 검색해 함께 점검한다.

## 6. 구현 순서

1. 통합 후보 브랜치의 다섯 커밋을 현재 main에 반영할 통합 브랜치를 준비한다.
2. 분석 결과·상세 조회의 소유자 검증과 Studio 세션 연결을 적용한다.
3. Studio 상태 조회의 세션 검사와 프런트엔드 전용 상태 API 호출을 맞춘다.
4. 원본 영상 재생의 소유자 검증을 적용하고 구형 단독 업로드 경로의 폐기 여부를 확정한다.
5. 전문가 분류 상태 조회를 로그인 회원 기준으로 변경한다.
6. 영상 접근 등급 저장 SQL을 보완한다.
7. 백엔드 테스트, 프런트엔드 테스트 및 빌드를 실행한다.
8. 모든 결과를 확인한 뒤에만 main 병합을 진행한다.

## 7. 검증 계획

| 검증 대상 | 반드시 확인할 상황 |
|---|---|
| 분석 결과 | 비로그인 401, 소유자 성공, 타 회원 404, 미완료 분석 거부 |
| 비교 상세 | 본인 공통 비교만 성공, 타 회원·정밀 분석·없는 ID 거부 |
| Studio 상태 | 업로드한 세션 성공, 다른 세션·세션 만료·일반 분석 ID 거부 |
| Studio 결과 | 업로드 세션에서만 성공, 로그인 분석 결과와 교차 접근 불가 |
| 원본 영상 | 본인 공통/정밀 영상 재생 및 Range 요청 성공, 타 회원·익명·고아 업로드 거부 |
| 전문가 분류 | 기존 ExpertActivityAccess 정책을 따르는 본인만 성공, 비로그인 401, 권한 없는 회원 403, 다른 전문가 자료 미노출 |
| 판매 등급 | 신규 등록·레거시 이관 후 등급 저장 확인, 일반 영상 수정 후 PACKAGE_ONLY 등 기존 패키지 등급 보존 확인 |

기존 후보 브랜치의 테스트를 재사용한다.
- AnalysisResultControllerTest
- AnalysisUserIdPersistenceTest
- StudioModelControllerTest
- UploadVideoOwnershipTest
- ReferenceClassificationMineAccessTest
- VideoCatalogPersistencePostgresTest

추가로 구형 POST /api/uploads를 410으로 종료하는 경우, 파일 저장이나 DB 기록이 발생하지 않는지 테스트한다. 최종 확인은 백엔드 전체 테스트와 프런트엔드 테스트·빌드로 진행한다.

## 8. 완료 조건

- 분석 ID나 업로드 ID를 알아내더라도 다른 회원의 영상·결과·상세 정보에 접근할 수 없다.
- Studio 시연은 시작한 브라우저 세션에서만 상태와 결과를 확인할 수 있다.
- 전문가 분류 상태는 기존 ExpertActivityAccess 정책을 통과한 로그인 회원에게 본인 자료만 반환한다.
- 영상의 판매 등급이 저장 전후 동일하며, 유료 영상이 기본값 FREE로 저장되지 않는다.
- 기존 영상 등록·분석·재생 기능이 정상 동작하고 전체 테스트가 통과한다.

## 9. 구현 전 확인 및 주의사항

- 구형 POST /api/uploads를 호출하는 외부 클라이언트가 있는지 확인이 필요하다. 저장소 내부 프런트엔드에서는 호출을 찾지 못했다. 외부 사용처가 있으면 폐기 대신 업로더 ID 저장 방식으로 전환한다.
- Studio는 현재 익명 시연 의도를 유지한다. 추후 여러 기기에서 결과를 이어 보려면 회원 소유 방식으로 별도 설계해야 한다.
- 현재 main의 StudioPage는 Spring Boot API를 사용하며 Vite 프록시도 /api만 설정되어 있다. FastAPI /studio-engine 직접 호출 차단은 이번 수정 대상이 아니다.
- 업로드된 `욜로 RAG 프로젝트 아이디어.txt`는 3인·4주 MotionBook MVP의 핵심 제품·AI 처리 설계다. 이 문서는 그 설계를 대체하지 않고 회원 소유권·영상 접근·결과 조회를 보강하는 별도 보안 설계다.
- 이 문서는 설계만 작성한 상태다. 브랜치 병합, 소스 수정, 테스트 실행은 아직 하지 않았다.


## 10. 2차 점검 결과 및 수정 사항 (2026-11-24)

### 확인 완료
- 통합 후보 브랜치는 main보다 5개 커밋 앞서 있다. 후보 브랜치에는 분석 결과 소유권, Studio 세션, 원본 영상 재생, 전문가 분류 상태, 영상 접근 등급 관련 코드와 테스트가 포함되어 있다.
- 일반 분석 INSERT에서 analysis_mode를 생략하는 것은 현재 V7 마이그레이션의 DEFAULT 'COMMON_COMPARISON'에 의존하는 동작이다. 후보 브랜치의 AnalysisUserIdPersistenceTest도 공통 분석이 해당 기본값으로 저장되는지 확인한다. 정밀 분석과 Studio 분석은 각각 PRECISION, MODEL_INFERENCE를 명시한다.
- VideoCatalog.save()는 신규 INSERT에는 access_mode를 저장하지만 ON CONFLICT UPDATE에서는 이 값을 덮어쓰지 않는다. 이는 의도된 동작이다. 패키지 전용 등급을 일반 영상 정보 수정이 초기화하지 않도록 보존하며, 등급 변경은 CommerceService 판매 설정 흐름이 담당한다. 이전 초안의 'UPDATE에도 EXCLUDED.access_mode 반영'은 잘못된 지시였으며 본 문서에서 바로잡았다.
- 기존 ExpertActivityAccess는 EXPERT/ADMIN 역할을 허용하고 USER 역할은 ACTIVE 전문가 자격이 있을 때 허용한다. 후보 브랜치의 ReferenceClassificationController는 이 정책 대신 expert_qualifications의 ACTIVE 여부만 직접 확인해 기존 EXPERT/ADMIN 계정을 막을 수 있다. 본 설계는 기존 공통 정책 재사용으로 정정했으며, 후보 브랜치 코드와 테스트도 이에 맞춰 조정해야 한다.

### 통합 전 해결해야 할 항목
1. 구형 POST /api/uploads는 후보 브랜치에서도 인증 없이 파일과 DB 행을 생성한다. 내부 프런트엔드 호출은 검색되지 않았지만 외부 사용처는 확인되지 않았다. 외부 사용처가 없다는 확인 후 410으로 종료하거나, 사용처가 있다면 업로드 소유자 컬럼과 인증 검증을 추가해야 한다. 결정 전에는 보안 수정 완료로 볼 수 없다.
2. main 작업 폴더에 AI 서버·프런트엔드·테스트·자료 파일의 미커밋 변경이 다수 존재한다. 후보 브랜치로 전환·병합·초기화하지 말고 현재 변경을 보존한 별도 작업 폴더에서 통합과 검증을 진행한다.
3. 후보 브랜치의 테스트 파일은 확인했으나 이번 2차 점검에서 실행하지 않았다. 테스트 통과로 간주하지 않는다.
4. StudioResultSession은 분석 ID별 세션 속성을 계속 추가하는 구조다. 반복 시연으로 세션 속성이 누적되지 않도록 최근 실행 수 제한 또는 만료 정리를 구현할 때 함께 검토한다.

### 2차 점검 결론
이전 초안에서 판매 등급 UPDATE 지시와 전문가 권한 정책을 수정했다. 통합 전 필수 결정은 구형 업로드 API 처리이며, 기존 main 작업 폴더의 미커밋 변경 보호가 우선이다. 현재는 설계 문서만 수정했으며 소스 코드와 Git 브랜치는 변경하지 않았다.

## 11. 구현 진행 결과 (2026-11-24)

### 구현 완료
- 구형 POST /api/uploads는 DispatcherServlet의 multipart 처리 전에 필터에서 HTTP 410 Gone을 반환한다. 파일 저장과 DB INSERT에 진입하지 않으며, 기존 로그인 사용자 소유 원본 영상 조회 API는 유지한다.
- 전문가 분류 상태 조회는 기존 ExpertActivityAccess 정책을 사용하고, 현재 회원 ID에 연결된 영상의 분류 상태만 반환한다.
- 위 두 변경의 회귀 테스트를 추가·수정했다.

### 검증 결과
- 백엔드 전체 테스트: 112개 실행, 실패 0개, 오류 0개, 34개는 PostgreSQL 환경 조건 등으로 건너뜀.
- 프런트엔드 테스트: 87개 통과, 실패 0개.
- 프런트엔드 라우트 검사: 28개 성공, 실패 0개.
- 프런트엔드 프로덕션 빌드: 성공.
- 프런트엔드 lint: 오류 0개, 기존 경고 2개(SiteHeader.jsx 미사용 변수 및 useEffect 의존성).
- Git diff 검사: 공백 오류 없음. Windows 줄바꿈 변환 경고만 표시됨.

### 현재 작업 위치
- 작업 브랜치: feature/security-hardening-20261124
- 작업 폴더: D:\academy\motionbook-security-hardening-20261124
- 기준 커밋: f76e48c
- 변경 파일 5개: LegacyUploadRetirementFilter.java, UploadController.java, ReferenceClassificationController.java, UploadVideoOwnershipTest.java, ReferenceClassificationMineAccessTest.java
- 아직 커밋·푸시·main 병합하지 않았다.
- 기존 main 작업 폴더의 미커밋 파일은 수정하거나 초기화하지 않았다.

### 남은 검증
- PostgreSQL 환경에서 건너뛴 통합 테스트 실행.
- 실제 운영과 동일한 프록시·세션 환경에서 영상 업로드/재생 및 Studio 세션 흐름 확인.
- 외부 클라이언트가 구형 POST /api/uploads를 호출하지 않는지 배포 환경 로그로 최종 확인.


## 12. Docker 통합·실행 검증 결과 (2026-11-24)

### 격리된 Docker 환경
- PostgreSQL 18.6 전용 컨테이너: motionbook-security-pg-20261124, host port 55435.
- Spring Boot 백엔드 전용 컨테이너: motionbook-security-backend-20261124, host port 18081.
- 테스트 DB 6개를 별도로 생성했다. 기존 개발 DB 컨테이너(55432, 55433)와 영구 볼륨은 사용·변경하지 않았다.
- PostgreSQL 마이그레이션 V1~V16 검증 및 적용 완료.

### PostgreSQL 통합 테스트
- AnalysisResultControllerTest: 7개 통과.
- AnalysisResultPostgresTest: 4개 통과.
- ExpertApplicationPostgresTest: 11개 통과.
- CommercePackagePostgresTest: 2개 통과.
- PurchaseApiPostgresTest: 12개 통과.
- VideoCatalogPersistencePostgresTest: 3개 통과.
- 합계 39회 실행, 실패 0, 오류 0, 건너뜀 0. 이 중 32개는 기존 전체 테스트에서 PostgreSQL 환경 조건으로 건너뛰던 테스트다.
- 기존 백엔드 전체 테스트 112개 통과(실패 0, 오류 0, PostgreSQL 조건으로 34개 건너뜀) 결과도 유지한다.
- 로그 감시를 추가한 뒤 UploadVideoOwnershipTest 6개도 다시 통과했다.

### 실제 HTTP 실행 확인
- 회원가입·로그인·세션 조회 성공.
- 정식 POST /api/analyses 업로드 접수: HTTP 202.
- 본인 원본 영상 조회: HTTP 200, 업로드 원본과 SHA-256 동일.
- Range 요청: HTTP 206, 요청한 100바이트 반환.
- 비로그인 영상 조회: HTTP 401.
- 다른 회원의 영상 조회: HTTP 404.
- 로그아웃: HTTP 204, 이후 세션 조회 HTTP 401.
- 구형 POST /api/uploads: HTTP 410, user_video_uploads 행 수 변화 없음.
- 구형 API 요청은 multipart 파싱 및 파일·DB 처리 전에 필터에서 종료된다.

### 구형 API 사용처 확인
- 프런트엔드 소스와 AI 서버 소스에서 POST /api/uploads 호출을 찾지 못했다.
- 저장소 내 관련 참조는 백엔드의 원본 영상 GET 경로, 구형 경로 차단 코드, 회귀 테스트, README 설명뿐이다.
- LegacyUploadRetirementFilter에 원격 주소·User-Agent·Origin을 기록하는 경고 로그를 추가했다.
- Docker 스모크 테스트에서 관측된 경고 로그 1건은 이번 테스트가 의도적으로 보낸 curl 요청(remoteAddress=172.20.0.1, userAgent=curl/8.21.0, origin=null)이다.
- 실제 운영 접근 로그는 이 작업 환경에 연결되어 있지 않지만, 사용자가 2026-11-24 외부 클라이언트의 호출이 없음을 최종 확인했다. 이 확인을 근거로 외부 사용처 확인 과제를 종료한다. 해당 판단 근거는 운영 담당자 확인이며, 운영 로그로 독립 검증한 것은 아니다.

### Docker 테스트 자원
- 검증 종료 후 테스트용 백엔드·PostgreSQL 컨테이너, 전용 네트워크 및 테스트 이미지를 정리한다.
- 테스트용 데이터는 기존 개발 DB와 분리되어 있으며 운영 데이터에는 접근하지 않았다.

### 최종 작업 상태
- 작업 브랜치: feature/security-hardening-20261124.
- 코드 변경 5개: LegacyUploadRetirementFilter.java, UploadController.java, ReferenceClassificationController.java, UploadVideoOwnershipTest.java, ReferenceClassificationMineAccessTest.java.
- API 안내 README와 본 설계 문서를 갱신했다.
- 커밋·푸시·main 병합은 하지 않았다. 기존 main의 미커밋 작업도 보존한다.


## 13. 외부 사용처 최종 확인 및 AI 포함 Studio 통합 검증 (2026-11-24)

### 외부 사용처 확인
- 사용자가 구형 POST /api/uploads를 호출하는 외부 클라이언트가 없음을 최종 확인했다.
- 구형 업로드 경로는 HTTP 410으로 종료하는 현재 구현을 유지한다. 외부 사용처 확인은 운영 담당자의 확인으로 종료했으며, 별도 운영 로그를 통한 독립 검증으로 표현하지 않는다.

### Docker 통합 환경
- PostgreSQL 18.6, Spring Boot 백엔드, FastAPI AI 서버, Vite 프런트엔드를 전용 Docker 네트워크에서 구동했다.
- 전용 PostgreSQL DB와 업로드 볼륨을 사용했다. 기존 개발 DB(55432, 55433) 및 데이터는 사용하거나 변경하지 않았다.
- AI 서버 /internal/health: HTTP 200.
- 프런트엔드 /studio 페이지: HTTP 200.
- Vite 동일 출처 프록시를 통한 /api/studio/models 조회: HTTP 200.
- PostgreSQL 마이그레이션 V1~V16 적용 완료.

### 실제 Studio 세션 흐름
- 테스트 영상: Pexels pushup_gym_floor.mp4.
- 실제 YOLO26n Pose 모델로 관절 추출: 91 프레임, 관절 가시성 coverage 1.0.
- Studio multipart 업로드: HTTP 202, QUEUED.
- 동일 브라우저 세션의 상태 조회: COMPLETED.
- 동일 세션의 분석 결과 조회: HTTP 200, MODEL_INFERENCE 결과 계약 확인.
- 결과 응답 Cache-Control: no-store 확인.
- 다른 세션의 상태 조회: HTTP 404.
- 다른 세션의 결과 조회: HTTP 401.
- 로그아웃: HTTP 204. 이후 동일 브라우저 세션의 상태 조회 HTTP 404, 결과 조회 HTTP 401.
- DB에서 analysis_jobs=COMPLETED 및 motionbook_model_results 저장 확인.

### 추가 테스트
- StudioModelControllerTest: 5개 통과.
- UploadVideoOwnershipTest: 6개 통과.
- 프런트엔드 단위 테스트: 87개 통과.
- 프런트엔드 라우트 검사: 28개 통과.
- Studio 모델 화면 테스트: 2개 통과.
- 프런트엔드 프로덕션 빌드: 성공.
- 프런트엔드 lint: 오류 0개, 경고 2개(SiteHeader.jsx 기존 미사용 변수 및 useEffect 의존성).

### 반드시 구분할 모델 한계
- 저장소의 ai-server/models에는 SQUAT, PUSHUP, PLANK 디렉터리의 .gitkeep만 있고 실제 model.json 및 manifest.json 학습 모델은 등록되어 있지 않다.
- 실제 Studio의 업로드·YOLO 관절 추출·AI 요청·DB 저장·브라우저 세션·결과 조회 연결을 검증하기 위해 격리된 임시 XGBoost 테스트 모델을 만들었다. modelVersion은 integration-smoke-fixture-do-not-use이다.
- 임시 모델은 합성 데이터로 만든 통합 테스트용이므로 자세 분류 정확도나 실제 운동 피드백의 타당성을 검증하지 않는다. YOLO 관절 추출은 실제 모델로 실행했지만 XGBoost 분류 결과는 실제 평가 결과가 아니다.
- 따라서 Studio 세션과 서비스 연결 검증은 완료했으나, 실제 자세 평가 시연은 운동별 정식 학습 모델과 manifest를 등록한 뒤 별도 검증해야 한다. 실제 모델이 없으면 해당 운동은 모델 준비 안 됨 상태로 표시되는 것이 정상이다.

### 정리 및 최종 상태
- 임시 AI·백엔드·프런트엔드·PostgreSQL 컨테이너, 네트워크, 볼륨, 테스트 이미지 및 합성 모델 파일을 삭제했다.
- 기존 개발 DB 컨테이너 두 개는 그대로 실행 상태이며 데이터는 보존했다.
- 외부 구형 API 사용처 확인과 Docker Studio 세션 통합 검증은 종료했다.
- 정식 XGBoost 모델 등록 및 모델 품질 검증은 별도 과제다.
- 커밋·푸시·main 병합은 하지 않았다. main 작업 폴더의 기존 미커밋 변경도 보존했다.
