# MotionBook UI 연동용 API 계약 초안

> **상태: 설계 초안.** 아래 엔드포인트는 아직 서버에 구현되지 않았습니다. 팀에서 정한 운동은 푸시업·스쿼트·플랭크 3종이며, 전문가 판매·관리자·피드백은 제안 단계입니다. 현재 UI의 전문가·가격은 시연용 샘플입니다.

## 공통 규칙

- 기본 경로: `/api`
- 응답: JSON, 영상 전송: `multipart/form-data`
- 인증: 일반 회원 / 전문가 / 관리자 구분 **제안**. 로그인 방식, 권한 범위 미정.
- ID: 운동 `exerciseId`, 전문가 `expertId`, 기준 영상 `referenceId`, 분석 `analysisId`
- 가격 단위: KRW(원). 실제 결제·구매·이용권 규칙 미정.
- 운동 종목: 푸시업·스쿼트·플랭크 3개. 현재 사진과 전문가·가격 정보는 **임시 표시**.

## 공개 조회 (UI 연동)

| 메서드 | 경로 | 용도 |
| --- | --- | --- |
| GET | `/api/exercises` | 운동 3종 목록 |
| GET | `/api/exercises/{exerciseId}` | 운동 상세 |
| GET | `/api/experts` | 전문가 목록 |
| GET | `/api/experts/{expertId}` | 전문가 프로필 |
| GET | `/api/references?exerciseId=&expertId=` | 운동·전문가별 기준 영상 상품 목록 |
| GET | `/api/references/{referenceId}` | 기준 영상 정보·가격·이용 가능 상태 |

### 응답 예시: 기준 영상 상세

```json
{
  "referenceId": 101,
  "exerciseId": 1,
  "expertId": 7,
  "title": "스쿼트 기준 영상",
  "priceKrw": 12000,
  "videoUrl": null,
  "processingStatus": "READY",
  "accessStatus": "NOT_DETERMINED"
}
```

`accessStatus` 및 가격은 제안 필드이며, 구매 정책 확정 후 조정합니다.

## 전문가 전용 (본인 리소스만 수정)

| 메서드 | 경로 | 용도 |
| --- | --- | --- |
| GET | `/api/experts/me` | 내 프로필 |
| PUT | `/api/experts/me` | 프로필 등록·수정 |
| GET | `/api/experts/me/references` | 내 기준 영상 목록 |
| POST | `/api/experts/me/references` | 영상·운동 ID·제목·가격 등록 |
| PATCH | `/api/experts/me/references/{referenceId}` | 제목·가격 등 수정 |
| DELETE | `/api/experts/me/references/{referenceId}` | 내 기준 영상 삭제 |

등록 요청: `multipart/form-data` — `video`, `exerciseId`, `title`, `priceKrw`. 반환: `referenceId`, `processingStatus`. 기준 영상 관절 추출은 공통 AI 처리 모듈을 이용하는 방향을 제안합니다.

## 사용자 분석

| 메서드 | 경로 | 용도 |
| --- | --- | --- |
| POST | `/api/analyses` | 사용자 영상 제출 및 비교 요청 |
| GET | `/api/analyses/{analysisId}/status` | 진행 상태 |
| GET | `/api/analyses/{analysisId}/result` | 비교 결과 |
| GET | `/api/analyses` | 내 분석 기록 |
| GET | `/api/analyses/{analysisId}` | 분석 기록 상세 |

분석 요청: `multipart/form-data` — `video`, `referenceId`. 반환: `analysisId`, `status`. 진행 상태 후보: `QUEUED`, `EXTRACTING`, `COMPARING`, `COMPLETED`, `FAILED`. 실제 비교 기준과 결과 JSON 스키마는 아직 미정입니다.

## 관리자 (회의 제안, 세부 미정)

| 메서드 | 경로 | 용도 |
| --- | --- | --- |
| GET | `/api/admin/experts` | 전문가 관리 목록 |
| GET | `/api/admin/references` | 기준 영상 관리 목록 |

관리자 심사·정지·삭제 권한과 신고 정책은 회의에서 확정되지 않았으므로 변경 API는 정의하지 않았습니다.

## 미확정 사항

1. 운동 3종별 관절 비교 기준 및 촬영 방향·점수 정의
2. 전문가 가입·인증·권한, 기준 영상 등록 승인 조건
3. 가격 설정 후 구매·이용권·결제 흐름
4. 전문가 직접 피드백 제공 여부 및 전달 방식
5. 비교 점수·피드백 생성 기준, 결과 데이터 규격
6. 관리자 권한과 운영 정책

**구현 범위:** 이번 변경은 UI 시연 및 API 명세 작성까지만 진행합니다. 백엔드, DB, 결제, YOLO 연동은 포함하지 않습니다.