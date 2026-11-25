# 회원 정보 관리 API

## 공통

같은 출처에서 기존 세션 쿠키를 사용합니다. 별도 회원 ID를 보내지 않습니다. PATCH, PUT, DELETE, POST에는 `X-MotionBook-Auth: 1`을 포함합니다. 응답에는 `Cache-Control: no-store`가 적용됩니다.

| 메서드 | 경로 | 요청 | 성공 |
| --- | --- | --- | --- |
| GET | `/api/auth/me` | 세션 | 200, 회원 DTO |
| PATCH | `/api/auth/me/profile` | JSON `{"nickname":"운동하는 사람"}` | 200, 회원 DTO |
| PUT | `/api/auth/me/profile-image` | `multipart/form-data`, 파일 필드 `image` | 200, 회원 DTO |
| GET | `/api/auth/me/profile-image` | 세션 | 200, `image/jpeg` |
| DELETE | `/api/auth/me/profile-image` | 세션 | 200, 회원 DTO. 이미 삭제된 경우 포함 |
| POST | `/api/auth/me/password` | JSON `{"currentPassword":"…","newPassword":"…"}` | 204, 본문 없음 |

회원 DTO에는 `memberId`, `email`, `role`, `nickname`, `profileImageUrl`이 있습니다. 사진이나 닉네임을 등록하지 않았다면 해당 필드는 `null`입니다. 닉네임은 공백 제거 및 NFC 정규화 후 유니코드 코드 포인트 기준 2~30개이며 중복을 허용합니다. 제어 문자와 비표시 문자는 거부합니다.

사진은 JPEG·PNG, 원본 2 MiB 이하, 가로·세로 각 4096픽셀 이하 및 총 1200만 픽셀 이하입니다. 가운데를 잘라 256×256 JPEG로 다시 인코딩합니다. 사진용 폴더 `member-profile-images`는 영상 썸네일과 구분합니다. 새 회원 응답의 `profileImageUrl`을 그대로 사용합니다. URL은 교체 시 변경되고 세션 회원의 현재 사진을 표시합니다. `FormData`를 보낼 때 브라우저가 multipart 헤더를 설정하도록 둡니다.

비밀번호는 현재 비밀번호를 확인한 뒤 기존 8~128자 규칙으로 변경합니다. 공백을 포함한 입력 그대로 검증합니다. 변경 성공 후 프런트 로그인 상태를 비우고 로그인 화면으로 이동합니다. 다른 기기의 이전 세션은 다음 보호 요청부터 401입니다. 배포 전에 생성된 버전 없는 세션도 재로그인이 필요합니다.

## 오류

오류는 `code`와 한국어 `message`를 반환합니다.

| HTTP | 코드 | 상황 |
| --- | --- | --- |
| 400 | `INVALID_INPUT` | JSON, 닉네임, 비밀번호 길이, 필수 입력 오류 |
| 400 | `INVALID_PROFILE_IMAGE` | 이미지 디코딩 실패 |
| 400 | `PROFILE_IMAGE_DIMENSIONS_EXCEEDED` | 이미지 치수 또는 총 픽셀 초과 |
| 401 | `AUTH_REQUIRED` | 비로그인·만료·무효화 세션 |
| 403 | `CURRENT_PASSWORD_MISMATCH` | 현재 비밀번호 불일치 |
| 403 | `REQUEST_FORBIDDEN` | 인증 헤더 누락 또는 cross-site 변경 요청 |
| 404 | `PROFILE_IMAGE_NOT_FOUND` | 로그인 회원의 사진 미등록 |
| 409 | `PASSWORD_CHANGE_CONFLICT` | 먼저 완료된 비밀번호 변경과 충돌 |
| 413 | `PROFILE_IMAGE_TOO_LARGE` | 원본 2 MiB 초과 |
| 415 | `UNSUPPORTED_IMAGE_TYPE` | 전송 형식, MIME 또는 이미지 형식 불일치 |
| 429 | `PASSWORD_CHANGE_RATE_LIMITED` | 서버 인스턴스에서 회원별 5분 동안 확인 요청 5회 초과. `Retry-After: 300` |
| 503 | `STORAGE_UNAVAILABLE` | 회원 DB 또는 이미지 저장소 오류 |

V17은 기존 UUID, 이메일, 역할, 해시 및 생성 시각을 그대로 유지합니다. 비밀번호 변경의 조건부 UPDATE는 해시와 자격 증명 버전을 함께 변경합니다. 전문가 자격, 소유권 및 구매 이용권에는 별도 검사 규칙이 적용됩니다.
