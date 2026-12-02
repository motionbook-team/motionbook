# PLANK performance narrative handoff fixtures

The `.json.fixture` files are byte-for-byte copies from
`MotionBook-PLANK-frontend-handoff-20261202.zip`, including all five cases.
They are JSON test inputs, not production data. The fixture suffix preserves
the supplied bytes without applying source-code formatting to research inputs.
`manifest.json` records the original ZIP paths and SHA-256 values.

Only tests and `plank-narrative-preview.jsx` import these files. The application
does not import them, register provisional endpoints, or provide a Mock fallback.
The internal `jobStatus` field is converted into an explicit public status only
at the test/preview boundary. No original fixture is edited.

Generate the interactive offline preview from `frontend`:

```sh
node scripts/plank-narrative-preview.mjs
```

Open the printed absolute HTML path in Chrome. The preview clearly labels Mock
data and uses a `connect-src 'none'` policy. It starts no server and cannot call
payment, analysis, authentication or narrative APIs.

The future narrative transport is injected as `source.read({ view, analysisId,
memberId, signal })`. Its URLs, authorization/error semantics and result-digest
contract require team agreement. Until then `PlankAnalysisReport` has no default
narrative transport. Existing production reports remain available unchanged.

`memberId` scopes local request/display state; it is not a substitute for server
ownership checks. A future transport must reuse the existing authenticated
`apiClient` and server authorization. This implementation compares the supplied
summary/detail analysis IDs, algorithm versions and result digests. It does not
invent a canonical JSON hash algorithm for the public result, which currently
does not expose that digest. Digest generation and API status/error handling
must be agreed with the backend owner before enabling the transport.
