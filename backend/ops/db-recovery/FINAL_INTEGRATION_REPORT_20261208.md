# MotionBook V37 integration review — 2026-12-08

## Candidate and independent validation

V37 backend candidate f4b6a21 retained in backup/db-v37-before-score-ui-20261208. Original 25- and intermediate 21-table versions remain preserved. Remote main and presentation environment were not modified.

- Independent reviewer Jehoon: 34 semantic comparison sections without differences; 86/86 original files preserved; member/expert/admin workflows and actual new PLANK observation completed, historical report and Motion Diary retrieval verified. Existing three baseline failures and preexisting missing CSVs reproduced. Source: Slack #database 1796695136.710759 and MotionBook-v37-independent-validation.zip (F0CQHFTTE5S).
- Reviewer Hyeonho: reported 15/15 assigned checks and 7/7 UI checks; 209 automated checks passed, one optional skipped. Source: Slack 1796700240.971439 and MotionBook-score-ui-handoff.zip (F0CQ84QAXJP). The UI report distinguishes human-reported checks and mock-based checks.
- UI ZIP SHA-256: 67b7adbdb7dbb91196a8f6d14fea5dff78f6b1a94482c32ce530cb9432880072. All five manifest hashes matched. Original score-removal patch applied without conflict. Additional changes: format changed files and correct a previously uncovered MyPage dashboard assertion to require the agreed score-hidden policy; strengthen existing real PostgreSQL classification/RAG test. No change to internal scoring, API/DB schema, or stored results.

## Integrated validation

- npm ci succeeded (0 audit vulnerabilities reported); Node 24.20.0, npm 11.19.0, Vite 8.3.5.
- Full frontend unit suite: 406 discovered, 405 passed, 0 failed, 1 optional actual history response skipped on first run. Generated an actual PostgreSQL-backed history API response using AnalysisHistoryPostgresTest on a disposable V37 clone; all 3 backend history tests passed and all 8 frontend history tests passed (0 skipped), including the formerly excluded check. All 406 distinct frontend unit cases thus passed across the runs.
- All 34 frontend route smoke tests passed. Production build exit 0 (existing large chunk warning), lint exit 0 (4 warnings), format check passed on all 15 changed frontend files.
- Default backend regression suite exit 0. Focused Studio, analysis result permissions, reference classification and RAG/feedback tests 35/35, including real PostgreSQL classification register/reset/approval, classification history, confirmed-only vector retrieval with synthetic vectors, feedback CRUD and constraints.
- Existing V37 explicit PostgreSQL suite: 168 cases, 165 passed; 3 unchanged baseline failures, 0 errors/skipped (see DB_DEEP_CONSOLIDATION_REPORT.md); payment suite 51/51 after rerun. No backend production source or schema changed in this integration.
- Isolated database motionbook_integrated_review_20261208 on port 55663, copied uploads, Spring Boot port 8094, FastAPI port 8014, PostgreSQL 18.6. All 37 migrations validated.
- Studio Python tests 3/3 including real XGBoost booster. Real local SQUAT MP4 processed with existing YOLO pose weights and a separately trained synthetic XGBoost test model, deliberately labeled ISOLATED-SYNTHETIC-TEST-ONLY; job 55a42b7d-d1b4-4e61-b9c8-edce3eda9393 completed, MODEL_INFERENCE stored in analysis_jobs, result returned in creator session. Anonymous result 401 and status 404, consistent with existing authorization tests; no result exposure. Synthetic model is outside repository and is not approved for deployment. This verifies positive end-to-end storage/workflow, not the accuracy of a production-trained model.

## Decision and remaining limitations

No new reproducible regression detected in tested scope. Ready for final team adoption decision, not automatic main merge. Existing production Studio registered XGBoost model artifacts are absent; keep unready status rather than deploy synthetic fixture. External Gemini inference/embedding API and real payment not executed; RAG retrieval and classification storage validated locally. No full-scale concurrency/performance or integrated actual browser E2E repeated for every team-owned screen. Three known prior failing backend tests and preexisting missing historic PLANK CSVs remain separately documented. Retain final integration logs under D:\academy\motionbook-db-deep-storage-20261208\integration-e2e; do not deploy test database or test model.
