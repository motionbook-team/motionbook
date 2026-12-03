# 전문가 공개 프로필

전문가 공개 프로필은 V20 `expert_public_profiles`에서 회원 UUID당 한 건을 저장한다. 닉네임과 사진은 기존 회원 정보에서 읽고, 활동 가능 여부는 `expert_qualifications`에서 읽는다. 자격증은 본인이 기재한 자격명과 발급기관으로 표시한다.

- `GET /api/experts?q=&page=0&size=20`은 공개를 선택한 ACTIVE 전문가를 닉네임으로 검색한다.
- `GET /api/experts/{expertId}`와 `GET /api/experts/{expertId}/profile-image`는 동일한 공개 조건을 검사한다. 사진은 공개 프로필이 게시된 동안 계정에 등록된 사진을 함께 제공한다. 응답은 `Cache-Control: no-store`로 제공하며 사진의 저장 키를 반환하지 않는다.
- `GET /api/experts/me/profile`은 본인의 프로필과 편집 가능 여부를 반환한다. 계정에 자격이 없거나 취소된 뒤에도 저장한 내용을 본인이 읽을 수 있다.
- `PUT /api/experts/me/profile`은 세션의 회원 UUID를 사용한다. `X-MotionBook-Auth: 1` 헤더와 `ACTIVE` 자격이 필요하다. 본문은 `specialties`, `experienceSummary`, `bio`, `coachingPhilosophy`, `credentials` (`name`, `issuer`), `published`를 받는다. 프로필 사진은 별도 공개 설정 없이 프로필 공개 상태에 연동된다. 처음 저장할 때 직접 공개를 선택하지 않으면 미공개로 유지된다. 닉네임이 없으면 공개를 시작할 수 없다.
- 공개 프로필 아래의 영상과 패키지는 기존 공개 카탈로그를 사용한다. V18의 패키지 전용 영상 필터를 유지한다. 구매·재생·분석·환불 권한은 기존 구매 및 이용권 데이터에서 판단한다.

프로필 수정은 자격 행을 `FOR SHARE`로 잠그고, 잠금 획득 후 상태를 확인하는 같은 트랜잭션 안에서 저장한다. 취소가 먼저 확정됐다면 저장을 거부한다. 저장이 먼저 확정됐다면 본문은 보존되며 취소로 공개가 중단된다.

향후 재승인되면 본인이 다시 공개해야 한다. 공개 조건에는 현재 자격 부여 시각과 마지막 취소 이벤트를 모두 반영한다. 재승인 기능과 과거 데이터의 소급 생성은 이 변경 범위에 포함되지 않는다.
