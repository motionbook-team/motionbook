# MotionBook 전문가 콘텐츠·패키지 통합

## 구성 기준

- 상품 및 구매·환불의 원본 데이터 모델은 main의 `products`, `product_videos`, `purchases`입니다.
- 전문가가 등록한 개별 영상은 원래 `reference_videos` ID와 분석 결과를 보존합니다.
- 패키지는 `video_packages`, `video_package_items`로 제목·순서·공개 상태를 관리합니다.
- 패키지의 `package_id`는 main 상품의 `product_id`와 동일하며, 포함 영상은 `product_videos`에도 연결됩니다.
- 별도 구매 테이블이나 별도 구매 권한 테이블을 생성하지 않습니다.

## DB 마이그레이션

| 버전 | 소유 기능 |
|---|---|
| V13 `create_products_and_purchases` | main의 상품·구매·환불 데이터 |
| V14 `video_packages_and_entitlements` | 영상 공개 상태, 패키지·포함 영상 |
| V15 `default_publication_for_standalone_videos` | 이전 단일 영상 공개 상태 보정 |

**기존 로컬 개발 DB 주의:** 이전 패키지 작업의 V13을 이미 적용한 DB에는 위 마이그레이션을 그대로 다시 적용할 수 없습니다. 이전 개발 DB를 삭제하거나 Flyway 이력을 임의로 변경하지 마세요. 백업 후 구매·권한 데이터를 main 스키마로 별도 이관해야 합니다. 통합 검증은 새 PostgreSQL 테스트 DB에서 수행했습니다.

## 전문가 작업

1. `/expert/manage`에서 단일 영상 또는 패키지를 등록합니다.
2. 패키지를 펼쳐 포함 영상을 관리하고, 패키지 정보는 접힌 카드에서 별도로 수정합니다.
3. 모든 영상이 `READY`이면 패키지를 공개합니다. 공개 시 유료 상품은 main의 판매 상태도 활성화합니다.
4. 비공개로 바꾸면 판매가 중단되며, 구매 완료자의 이용 권한은 유지됩니다. 재공개도 가능합니다.
5. 구매 이력이 있는 패키지는 삭제할 수 없습니다. 구매 완료 상태에서 패키지 구성을 변경할 수 없습니다.
6. 단일 유료 영상을 공개하면 main 전문가 상품 API를 사용해 판매 상품도 등록합니다.

## 이용자 경로

- `/library`: 공개 단일 영상 및 패키지 카드
- `/videos/:id`: 단일 영상 상세, 구매 및 자세 비교
- `/packages/:id`: 패키지 상세와 포함 영상 선택 시청
- `/my-learning`: 구매 완료한 콘텐츠 목록

## 주요 API

| API | 역할 |
|---|---|
| `GET /api/products/by-reference/{id}` | main 개별 영상 상품 조회 |
| `PUT /api/experts/me/products/by-reference/{id}` | main 개별 영상 판매 상태 관리 |
| `POST /api/purchases` | main 개별 영상 가상 구매 |
| `GET /api/purchases/me` | main 구매 내역 |
| `POST /api/purchases/{id}/refund` | main 환불 |
| `GET /api/references/{id}/entitlement` | main 구매 기반 영상 이용 권한 |
| `POST /api/experts/me/packages` | 패키지 등록 |
| `PUT /api/experts/me/packages/{id}` | 패키지 정보·구성 수정 |
| `POST /api/experts/me/packages/{id}/publish` | 공개·재공개 |
| `POST /api/experts/me/packages/{id}/archive` | 비공개 |
| `DELETE /api/experts/me/packages/{id}` | 구매 이력이 없는 패키지 삭제 |
| `POST /api/packages/{id}/purchase` | main 구매 테이블을 사용하는 패키지 구매 |
| `GET /api/purchases/me/learning` | main 구매 내역을 영상/패키지 콘텐츠 목록으로 조회 |
| `GET /api/experts/me/sales` | main 구매 기록에 기반한 전문가 판매 내역 |

구매·환불은 현재 실제 결제 대행사가 없는 **가상 구매 흐름**입니다. `COMPLETED`는 구매 기록 완료 상태이며 실제 결제 금액을 의미하지 않습니다.

## 통합 테스트

- 프런트엔드: `npm run build`, `npm run lint`, `npm run test:unit`, `npm run test:routes`
- 백엔드: `.\mvnw.cmd test`
- PostgreSQL 추가 검증: `CommercePackagePostgresTest`, `PurchaseApiPostgresTest`
- PostgreSQL 테스트는 전용 데이터베이스에서만 명시적 환경변수로 활성화됩니다.
