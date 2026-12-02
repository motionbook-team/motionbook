# PLANK report fixtures

These four files preserve the supplied actual adapter results from
`MotionBook-PLANK-team-handoff.zip`, `01_RESULT_SAMPLES/actual-service/`.
They are test inputs, not live MotionBook member records. The handoff uses
illustrative UUIDs and contains no original input video or model weights.

- shared-storage: completed observation with empirical reference channels
- unsuitable-reference: completed user observations; reference comparison withheld
- observation-insufficient: NOT_COMPARABLE, no observed person / no set candidates
- analysis-failure: FAILED execution

Measurements and feedback are unchanged. Defensive cases created in the test
are explicitly synthetic mutations and do not represent an actual analysis.
Fixtures are imported only by tests; production components contain no defaults,
API calls, artifact URLs, or automatic fixture loading.
