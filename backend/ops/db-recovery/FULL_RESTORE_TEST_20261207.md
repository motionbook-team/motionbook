# MotionBook V26 전체 백업 복원 및 V27 복구 최종 검증

검증일: 2026-12-07 (KST)

## 전달받은 백업

`C:\Users\M\Downloads\MotionBook-V26-DB-and-storage-backup`

ZIP 원본 크기: 640,524,187 bytes (약 611 MiB)

- `motionbook-v26.dump`: PostgreSQL custom dump, 104,651 bytes
- PostgreSQL 18.6 / pgvector 0.8.1
- Flyway V1~V26, 26개 성공
- 파일 저장소: 315개, 672,616,923 bytes
- SHA256SUMS.json: 324개 항목 전부 일치
- UUID 파일 연결 검사: 80개, 누락 0개

## 실제 복원 검증

기존 DB를 덮어쓰지 않고 신규 격리 DB 두 개를 만들었습니다.

- `motionbook_v26_received_fingerprint_20261207`
- `motionbook_v26_received_fullrestore_20261207`

첫 번째 DB에서 백업의 `DB_TABLE_FINGERPRINTS.json`과 26개 테이블 행 수가 모두 일치했습니다.

원본 V26 데이터:
- 회원 9명
- 기준 영상 32개
- 구매 8건
- 분석 작업 24건
- 분석 결과 20건

## 충돌 영상 데이터 확인

UUID `0b881423-d965-403e-ac58-f351d2567c2d`의 실제 영상·상품·구매·환불·결제·정밀 분석 데이터가 모두 백업에 존재했습니다.

- 기존 영상 1개
- 연결 상품 1개
- 구매 2건 (완료 1, 환불 1)
- 결제 주문 2건
- 정밀 분석 작업 7건
- 분석 결과 4건
- 분류·임베딩·분류 이력 각 1건

## 프로필 파일 불일치 해소

이전에 비교했던 12월 7일 사전 백업 폴더가 아니라, 이번 전체 V26 백업에서 정확한 원본 프로필을 찾았습니다.

- 실제 SHA-256: `3ea3230596ef744023cf0c3b6196ab6f62cf9e4b6bc16f5bc663c37165c7346f`
- 증빙 해시 및 SHA256SUMS.json과 일치
- 런타임 프로필 검증 통과

기존 영상 MP4도 증빙 해시와 일치하고 FFmpeg 디코딩을 통과했습니다.

## V27 복구 실행

`motionbook_v26_received_fullrestore_20261207`에 기존 V27 복구 SQL을 실행했고 COMMIT 성공했습니다.

- Flyway V27 이력 기록
- 신규 MOCK 전문가 1명 및 기준 영상 2개 등록
- 기존 충돌 영상은 그대로 보존
- 기존 구매·결제·분석·결과·분류·임베딩 이력 모두 보존

V27 적용 후:
- 회원 10명
- 기준 영상 34개
- 기존 구매 2건, 결제 주문 2건, 정밀 분석 7건, 결과 4건 유지

## Spring Boot

복구된 격리 DB에 Spring Boot를 실제 연결해 정상 기동했습니다. Flyway 27개 마이그레이션 검증 성공, DB 버전 V27 확인.

## 결론

**실제 V26 전체 백업 복원과 V27 충돌 복구 검증을 완료했습니다.**

원본·발표용 DB와 원본 파일 저장소는 변경하지 않았습니다. GitHub 원격 main 및 실제 DB 반영은 별도 승인 전까지 대기합니다.
