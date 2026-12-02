# PLANK 수행 설명 프런트엔드 인계

기준은 팀원2 PLANK 보고서의 #49 HEAD `75c714f5fbf45739c2eb393a6e543ae5e852da0f`다. 관측형 PLANK 판별, 결과 상태, 보고서와 이력은 기존 구현에서 가져온다. 이 문서의 설명 조회는 검토용 격리 브랜치에서 사용하는 계약이다.

## 실제 JSON 예제

각 폴더의 `result.json`은 저장된 실제 내부 분석 결과다. 공개 결과를 흉내 낼 때 API의 작업 상태 조회를 사용한다. `summary.json`과 `detail.json`은 현재 격리 분기의 설명 조회 형식이며 동일한 분석 ID와 결과 해시를 가진다. 생성은 저장 자료 재사용으로 이뤄졌다.

| 폴더 | 작업 상태 | 전문가 기준 | 설명 상태와 출처 |
| --- | --- | --- | --- |
| `completed` | COMPLETED | 미제공 | READY · 기존 엔진의 실제 결과 |
| `reference` | COMPLETED | 관측 가능한 일부 특징에 적용 | READY · 수정 엔진의 실제 결과 |
| `reference-withheld` | COMPLETED | 영상 제공, 해당 비교 보류 | READY · 기존 엔진의 실제 결과 |
| `not-comparable` | NOT_COMPARABLE | 보류 | READY · 수정 엔진의 실제 관측 보류 결과 |
| `response-only` | COMPLETED | 미제공 | RESPONSE_ONLY · 실제 완료 결과를 사용하고, 격리 사본에서 상세 자료만 제공하지 않은 검증 |

모든 관측형 예제의 점수는 명시적인 null이다. `READY`는 수행 설명 파일을 준비했다는 뜻이며 운동 분석의 비교 가능 여부는 분석 상태가 나타낸다. `PENDING`, `ABSENT`, `FAILED`에서도 기존 보고서를 계속 표시한다. `RESPONSE_ONLY`에는 확인 가능한 응답의 설명을 표시하고 프레임 수준 근거가 생겼다고 가정하지 않는다.

## 기존 보고서와 연결

1. 기존 `loadAnalysisReport`와 `adaptPlankReport`를 사용한다. 이미 소유권과 일치하는 `PRECISION / PLANK / OBSERVATION` 보고서가 확인된 뒤 `GET /api/analyses/{analysisId}/plank-narrative?view=summary`를 요청한다. 확인 전이나 다른 운동에서 이 API를 호출할 필요가 없다.
2. 정상 요약의 `summary.overview.ko`를 먼저 표시한다. `summary.axisPlacements`가 네 영역별로 `{itemId, mode}` 배열을 제공한다. `DISPLAY`에서 본문을 보여주고 `REFERENCE`는 해당 `itemId`로 연결한다. 본문은 `summary.presentationByItemId[id].ko`를 우선 사용한다. `.presentationFromExplanationId`가 있으면 `items[].id`로 조인해 `.presentation.ko`를 사용한다.
3. `summary.uncertaintyExplanationIds`, `userView.importantUncertaintyIds`와 상세의 `preservedHolds`를 유지한다. `summary.feedbackCheckIndexesByCategory`의 정수 배열은 0부터 시작하는 `nextAttemptChecks` 배열 인덱스다. 동일 안내가 여러 근거를 가리킬 때 `detail.performanceNarrative.detail.feedbackSourceIndexesByDisplayIndex`를 확인한다.
4. 세부 보기를 요청하면 `view=detail`을 사용한다. summary와 서로 다른 `analysisId`, `algorithmVersion`, `resultSha256`이면 한 화면에 혼합하지 않고 새 요약을 요청한다. 로그인 회원 또는 분석 ID가 바뀌면 요청과 표시 상태를 초기화한다. CSV·영상은 기존 허용 아티팩트 API를 사용한다.

## 요청 항목과 실제 자료

아래의 `result`는 `result.json`, `detail`은 상세 응답의 `detail` 객체다. 초는 영상 시간축이다. 값이 없을 때는 빈 배열, 필드 생략, null과 상태 표시를 각각 존중한다.

| 요청 정보 | 실제 경로와 자료형 | 해석 범위 |
| --- | --- | --- |
| 자세 유지 구간과 관측 시간 | `result.plankDetails.sets[].continuity.{observedStartSeconds,confirmedAtSeconds,endCandidateSeconds,observedSupportSeconds,continuityWithheldSeconds}` 숫자 또는 null. 상세 `explanations[]`의 `type=SUPPORT_CANDIDATE`, `facts.supportDecisions` | 영상에서 지지 배치가 관측된 시간과 시작 확인·경계. 실제 운동 수행시간 및 두 구간의 세트 동일성은 별도 판단 |
| 부위·특징과 시간 | `detail.explanations[]`의 `type=SAME_RUN_OBSERVED_SPAN`, `featureDependencies[]` 객체, `facts.{modelSide,stabilityLabel,firstFrame,lastFrame}`, `timeRange.{startSeconds,endSeconds,endBound}` | 대표적인 직접 관측 구간. 전체 변화 목록은 제공하지 않으며 모델 좌우를 해부학적 확정으로 바꾸지 않음 |
| 변화와 방향 | 같은 항목의 `facts.referenceRangeLabels`와 기존 `result.plankDetails.sets[].alignment[basis].channels[].observedCounts`. `OUT_ABOVE`, `OUT_BELOW`, `IN_RANGE` 문자열이 조건부로 존재 | 해당 특징값과 기준의 관계. 실제 신체가 움직인 방향, 움직임의 원인, 모든 변화의 정확한 경계는 제공하지 않음 |
| 초기·고정·전문가 기준 차이 | `result.plankDetails.sets[].alignment.{initial,fixed,expert}`와 각 `channels[]`의 `side`, `feature`, `status`, `reason`. `result.plankDetails.referenceComparison.comparisonStatus`, `summary.json`의 `userView.referenceContext` 객체 또는 null | 초기 자세는 개인 수행 안의 참조다. 미제공, 비교 보류, 일부 채널 비교 가능을 구분한다. 범위 차이는 자세 우열이나 교정 효과를 뜻하지 않는다. |
| 기준 재진입과 유지 | 상세 `type=RECOVERY_EXAMPLE`의 `facts.{state,reentrySeconds,confirmedSeconds,rightCensored,leftCensoredOrUnknown}`. 시간은 숫자 또는 null. 집계는 `result.plankDetails.sets[].recovery.{initial,fixed,expert}` | 재진입과 이후 유지 규칙 확인을 구분한다. 생리적 회복, 자세 교정 성공 및 실제 운동 학습은 측정하지 않는다. |
| 다음 운동에서 확인 | `nextAttemptChecks[]`의 `kind`, `presentation.ko`, `explanationId`, `evidenceIds[]` | 영상과 촬영 조건을 다시 확인하는 권고. 관절 교정 방향이나 근력 부족 원인은 제공하지 않는다. |
| 관측 및 보류 | `detail.preservedHolds[]`의 `original`과 `evidenceId`, 각 `explanations[].availability`, `limitations[]`, `result.plankDetails.mandatoryHolds[]`, `evidenceLink.reason` | 필수 보류를 유지한다. 근거 자료 부족과 실제 수행 상태를 구분한다. |
| 요약과 원본 연결 | `summary.detailItemIdsInTimeOrder[]`, `detail.performanceNarrative.detail.itemsById`, `detail.explanations[].evidenceIds[]`, `detail.evidence[id]` | `ex-...`는 설명 ID, `ev-...`는 근거 ID다. 근거 객체의 `source`, `sourceSha256`, `locator.dataRows` 또는 `locator.jsonPointer`로 원천을 역추적한다. 파일명은 논리 이름이다. |

고정·개인·전문가 기준 중 일부만 사용할 수 있는 경우 나머지 기준 결과와 사용자 자체 관측은 유지한다. `featureContext`와 `temporalRelations`는 상세 근거가 있는 응답에서도 가용한 부분만 존재할 수 있다. 시간 표시의 `endBound`를 유의하고 점·후보·끝 검열을 하나의 확정 경계로 합치지 않는다.

## 보고서 표현 예시

- “영상에서 지지 배치를 확인한 구간을 중심으로 자세 변화와 관측 범위를 보여 드립니다.”
- “이 특징은 개인 초기 범위 안에서 관측됐으며, 전문가 영상에서 얻은 범위와는 차이가 있었습니다.”
- “기준 범위에 다시 들어온 표본이 있지만, 이후 유지까지 확인할 관측은 부족했습니다.”
- “자세 변화는 관측된 일부 구간에서 골라 표시합니다. 상세 근거에서 관련 특징과 비교 기준을 확인할 수 있습니다.”

표현 예시는 표시 방식의 예다. 화면에서 보여 줄 숫자·문장·보류는 해당 사례 JSON에서 가져온다.
