# MotionBook 영상 등록·패키지 판매 MVP

## 현재 구현

전문가 관리: `/expert/manage`는 `콘텐츠 관리 / 판매 내역` 메뉴로 구성합니다. 콘텐츠 관리에는 `단일 상품 / 패키지 상품` 두 탭만 있습니다. 단일 상품은 기존 영상 1개 등록 폼을 유지하고 분석 완료 후 해당 상품을 공개합니다. 패키지 상품은 한 상품 등록 폼에서 `+ 영상 추가`로 영상 파일·제목·운동 종류·촬영 방향을 쌓고 순서를 조정하여 하나의 게시물로 저장합니다. 기존 영상을 골라 함께 묶는 것도 가능하며, 영상별 분석 완료 후 판매 등록할 수 있습니다. 패키지 전용 영상은 단일 영상 공개 목록에 중복 노출하지 않습니다. 업로드 도중 실패하더라도 성공한 영상은 다시 업로드하지 않고 재시도할 수 있습니다.

사용자: `/packages`에서 상품 검색, `/packages/:id`에서 상세/테스트 구매, `/my-learning`에서 구매한 강의 조회, `/videos/:id`에서 영상 시청 및 자세 비교.

**패키지 구매 1회로 모든 포함 영상의 시청과 AI 자세 비교 권한을 함께 부여**합니다. AI 자세 비교를 별도 판매하지 않습니다.

## DB

기존 `reference_videos`, `analysis_jobs`, YOLO, Gemini/RAG, Studio XGBoost 로직은 보존합니다.
Flyway `V13__video_packages_and_entitlements.sql`을 추가했습니다.

| 테이블 | 역할 |
|---|---|
| `reference_videos` | 기존 영상 + 공개 상태, 판매 유형 |
| `video_packages` | 패키지 판매자, 제목, 가격, 상태 |
| `video_package_items` | 패키지에 포함된 영상 및 순서 |
| `purchases` | 개별 영상 또는 패키지의 구매 이력, 구매 시점 금액 |
| `purchase_video_grants` | 구매자가 이용할 수 있는 영상별 영속적 권한 |

`publication_status`: `DRAFT`, `PUBLISHED`, `ARCHIVED`.
`access_mode`: `FREE`, `INDIVIDUAL`, `PACKAGE_ONLY`, `BOTH`.
YOLO `processing_status`와 상품 공개 상태는 서로 다릅니다.

마이그레이션 전 기존 영상은 공개 상태를 유지하고 가격이 있으면 개별 판매로 전환됩니다.
업로드한 새 영상은 비공개 임시저장으로 시작합니다.
패키지에 포함된 영상을 무조건 무료로 취급하지 않으며, 기존 무료 공개 영상은 그대로 무료 상태를 유지합니다.
판매 이력이 있는 패키지의 영상 구성은 바꿀 수 없고, 판매를 중단해도 기존 구매 권한은 유지됩니다.
판매 후 가격은 별도로 변경할 수 있으며 기존 구매 기록에는 구매 당시 금액이 그대로 보존됩니다.
판매되거나 패키지에 편성된 영상의 물리적 삭제는 차단됩니다.

## 이미지

영상 커버: `backend/uploads/thumbnails/videos/<reference-id>.jpg`
패키지 커버: `backend/uploads/thumbnails/packages/<package-id>.jpg`

업로드 가능한 이미지: 브라우저 JPG/PNG/WebP, 최대 8MB. 브라우저에서 JPEG로 바꿔 서버에 640×360으로 저장합니다.
커버는 구매 전에도 공개할 수 있지만, 원본 유료 영상 스트리밍 및 AI 비교는 구매 후에만 허용합니다.

## API

- `POST /api/experts/me/references`: 전문가 기준 영상 등록 (YOLO 분석 후 준비 상태 반영)
- `GET /api/experts/me/video-status`: 비공개 포함 내 영상 목록
- `POST /api/experts/me/references/{id}/publish`: 영상 공개
- `GET /api/packages`: 공개 패키지
- `GET /api/packages/{id}`: 패키지 상세
- `GET|POST /api/experts/me/packages`: 내 패키지 조회·생성
- `PUT /api/experts/me/packages/{id}`: 판매 전 수정
- `POST /api/experts/me/packages/{id}/publish`: 판매 시작
- `POST /api/experts/me/packages/{id}/archive`: 신규 판매 중단
- `POST /api/purchases/demo`: 개발용 테스트 구매
- `GET /api/purchases/me`: 구매 목록
- `GET /api/experts/me/sales`: 전문가 판매 내역 (테스트 구매는 실제 매출에 미산입)
- `GET /api/references/{id}/access`: 해당 영상 접근 권한
- `GET /api/references/{id}/video`: 구매 권한 적용 스트리밍
- `POST /api/analyses`, `POST /api/precision-analyses`: 동일 권한 검사 후 AI 분석
- `POST /api/experts/me/references/{id}/thumbnail`: 영상 대표 이미지
- `POST /api/experts/me/packages/{id}/thumbnail`: 패키지 대표 이미지
- `GET /api/references/{id}/thumbnail`, `GET /api/packages/{id}/thumbnail`: 커버 조회

영상 관리 API는 로그인 세션의 `EXPERT` 역할과 소유자를 확인하며, 임의로 전달된 `expertId`만 신뢰하지 않습니다.
상태 변경 API에 `X-MotionBook-Auth: 1` 헤더를 요구하며 명시적 교차 사이트 요청을 거부합니다.

## 테스트 구매의 경계

실제 결제사·결제 승인·환불·정산 연동은 **아직 구현되지 않았습니다**.
테스트 구매는 `DEMO_GRANTED` 상태로 기록됩니다. 실제 매출로 집계하지 않습니다.
일반 백엔드 실행의 기본값은 `motionbook.purchases.demo-enabled=false`입니다.
루프백 전용 개발 실행기 `run-dev.ps1`에서는 테스트 구매를 활성화해 화면 흐름을 검증합니다.

개발 환경: 프론트엔드 5173, 백엔드 8081, AI 8000, 신규 PostgreSQL 55433.
기존 55432 데이터베이스 및 기존 업로드 파일은 보존합니다.

## 검증

프론트: `npm run lint`, `npm run test:unit`, `npm run test:routes`, `npm run build`.
백엔드: `.\mvnw.cmd -q '-Dtest=*,!ReferenceExerciseControllerTest' test`.
실제 서버에서는 임시 계정과 실제 MP4 2개로 업로드→YOLO READY→패키지 등록·공개→구매 전 차단→구매 후 시청·분석 권한→판매 중단 후 권한 유지 흐름을 확인했습니다.
별도 이미지·판매 이력 통합 시험도 검증 후 임시 사용자, DB 행, 이미지 파일을 삭제했습니다.

## 별도 후속 과제

실제 PG 결제, 승인/취소/환불/영수증, 운영용 스토리지·백업·모니터링, 운영 배포.
Studio XGBoost 운동별 모델 학습은 이 판매 기능과 별도로 팀원이 수행합니다.
