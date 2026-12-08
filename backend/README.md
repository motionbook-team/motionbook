# V14 migration cutover notice

The active Flyway chain is V1-V14 only. Existing V38/older databases must not be opened with this chain. Provision a new database and restore validated business data without old Flyway history. See [V14 validation and deployment](ops/db-recovery/FINAL_V14_VALIDATION_20261208.md). Legacy instructions below are historical where they reference earlier migration versions.

# MotionBook 백엔드 (차지환 담당)

영상과 운동 정보에 사용하는 데이터베이스를 **PostgreSQL + Flyway**로 통일했습니다.
로그인·결제·AI 분석 기능은 기존 팀원 역할대로 분리합니다.

## 한 번에 실행하기

1. **Docker Desktop**을 실행합니다.
2. 프로젝트 최상위 폴더의 `run-dev.cmd`를 더블클릭합니다.
3. 스크립트가 PostgreSQL을 먼저 준비하고 백엔드(8081)·프론트엔드(5173)를 실행합니다.

최초 실행 시 PostgreSQL Docker 이미지를 내려받기 때문에 시간이 걸릴 수 있습니다.
Java 17, Docker Desktop, 영상 검사용 FFmpeg가 필요합니다. Maven은 스크립트가 자동 준비합니다.

## 저장 방식

| 데이터 | 저장하는 곳 |
| --- | --- |
| 전문가 기준 영상 제목·가격·처리 상태 | PostgreSQL `reference_videos` |
| 사용자 영상 업로드 정보 | PostgreSQL `user_video_uploads` |
| DB 변경 이력 | PostgreSQL `flyway_schema_history` |
| MP4·MOV·WebM 원본 영상 | `backend/uploads/` 로컬 폴더 |

기존 `backend/data/references/*.properties` 파일이 있으면 첫 실행 때 DB로 한 번 복사하고
`backend/data/references-imported/`에 **삭제하지 않고 보관**합니다.

## Flyway 규칙

- 변경 파일 위치: `backend/src/main/resources/db/migration/`
- 초기 버전: `V1__create_video_tables.sql`
- 다음 구조 변경은 `V2__...`, `V3__...` 식의 **새 SQL 파일**을 작성합니다.
- 팀에 공유한 기존 `V1`은 고치지 않습니다. Flyway가 적용 여부와 내용 변경을 검사합니다.
- Spring Boot 실행 시 적용하지 않은 변경 파일만 자동 실행합니다.
- 회원·전문가, 구매·결제, AI 분석 결과 테이블은 담당 팀원이 변경 파일을 추가하면 됩니다.
- `schema.sql`이나 자동 엔티티 생성으로 별도 테이블을 만들지 않습니다.

## 로컬 개발 DB

- DB: `motionbook`
- 접속 주소: `127.0.0.1:55432`
- 개발용 계정: `motionbook_dev`
- 개발용 비밀번호: `motionbook_dev` (**로컬에서만 사용**)

개발 환경이 아닌 곳에서는 다음 환경변수로 접속 정보를 교체합니다.
`MOTIONBOOK_DB_URL`, `MOTIONBOOK_DB_USER`, `MOTIONBOOK_DB_PASSWORD`.

DB 컨테이너는 `backend/compose.yaml`로 관리하며, DB 데이터는 Docker 볼륨에 남습니다.
`docker compose down`은 DB 볼륨을 유지하지만 **`docker compose down -v`는 데이터를 삭제**하므로 사용하지 마세요.

## 기존 API 유지

기존 페이지/API 요청 주소는 변경하지 않았습니다.

- 운동 조회: `GET /api/exercises`, `GET /api/exercises/{exerciseId}`
- 기준 영상 조회·등록·수정·삭제: `/api/references`, `/api/experts/me/references`
- 사용자 영상 업로드·재생: `/api/uploads`
- 관리자 영상 관리: `/api/admin/references`
- AI 분석 API: `/api/analyses` (실제 AI 서버 연결 전)

영상은 MP4·MOV·WebM, 200MB 이하, 3분 이하로 검증합니다.
기준 영상은 실제 AI 준비가 끝나기 전 `PROCESSING`으로 유지됩니다.

**주의:** 인증/권한 확인은 아직 팀원 연동 전이므로 서버를 인터넷에 노출하지 마세요.
