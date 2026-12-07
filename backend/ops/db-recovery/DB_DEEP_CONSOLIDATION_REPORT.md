# DB deep consolidation candidate — 2026-12-08

## Scope and recovery boundaries

- Baseline: actual received V26 backup recovered to V27; intermediate V31 candidate (commit 3a730b8).
- V31 recovery branch: backup/db-21-tables-20261208 (3a730b8b0c2af862b87ec6dfd981cbd362f1ecd7).
- V31 dump: D:\academy\motionbook-db-candidate-storage-20261207\v31-preserved-20261208.dump (99,028 bytes).
- V37 candidate: codex/db-deep-consolidation-20261208, isolated PostgreSQL database motionbook_db_deep_20261208 and copied storage.
- Remote main, presentation database, V27 baseline and V31 database are not release targets. No automatic deployment.

## Results

| Metric | V27 | V31 | V37 |
|---|---:|---:|---:|
| Physical service tables (excluding Flyway) | 25 | 21 | 14 |
| Physical service-table columns | 227 | 206 | 200 |
| Physical relation bytes including indexes and TOAST | 1,343,488 | 1,236,992 | 1,097,728 |
| Public compatibility views | 0 | 3 | 11 |

V27 to V37: 44% fewer physical tables, 11.9% fewer physical columns, 18.3% smaller measured relation footprint on the same small dataset. These are point-in-time storage measurements, not latency or throughput benchmarks. Eleven compatibility views preserve the old query contracts; the count of logical query interfaces has not decreased equivalently. Owner-row consolidation broadens the scope of some row locks.

V32–V36 merge expert public profiles and qualifications into members, reference classifications and vector embeddings into reference videos, and analysis results into analysis jobs. V37 consolidates reviews, comments and likes into typed reference feedback rows. Application upsert/write paths are adapted where needed. Existing independent history and transaction entities remain separate. Existing demo feedback user policy is unchanged.

## Validation evidence

- V27 vs V37: 25 retained datasets (original column projection, sorted JSON row fingerprints and row counts, including V1–V27 history) matched; zero differences. Removed training table was empty.
- V31 vs V37: 25 projected datasets matched; zero differences. 315 storage files matched by SHA-256.
- All 37 Flyway migrations validated; PostgreSQL 18.6 / Spring Boot 4.1.2 startup succeeded on the isolated copy. Zero unvalidated database constraints.
- Base test run exited 0. Explicit PostgreSQL suite final results: 168 tests, 165 pass, 3 preexisting failures, 0 errors, 0 skipped.
- CommercePackage 2/2; KakaoPayment 51/51; ProductWriteQualification 39/40; PurchaseApi 12/12; PurchaseSellerActive 30/30; ExpertApplication 11/13; ExpertPublicProfile 10/10; AnalysisHistory 3/3; DbConsolidation 1/1; AnalysisResult 5/5; DeepConsolidationInteraction 1/1.
- Three failures reproduced on unchanged V27 in the earlier validation: ProductWriteQualification.activeAdminCanManageOtherSellerWithoutRequiringSellerQualification; ExpertApplication.approvedUserManagesOwnVideoAndPackageButCannotSellPackageVideoIndividually; ExpertApplication.qualificationKeepsOwnershipAndExistingAdministratorExceptions. Not fixed in this schema-only scope.
- Initial concurrent test run had a fake payment gateway 5-second latch timeout in delayedOriginalApprovalDuringRecoveryIsAppliedOnceOrCompensated. Both parameterizations passed isolated rerun; subsequent complete payment suite passed 51/51 with unchanged payment logic and timeout. No reproducible new failure observed; timing sensitivity remains possible.
- Positive model and PLANK observation migration, new feedback CRUD, classification registration/reset, vector retrieval, cascade and rating constraint verified. Separate V31 clone with one existing comment, review and like migrated all three rows identically.
- Evidence logs and projected fingerprints retained under D:\academy\motionbook-db-deep-storage-20261208. The synthetic feedback migration database is for testing only (direct SQL; its Flyway history is not a release baseline).

## Release decision

Local candidate for independent team review only. Real external payments, fresh external AI inference, large-volume performance and full browser/device end-to-end validation were not performed. Existing demo feedback identity policy and three baseline test failures remain unchanged. Do not apply migrations alone to a running old application; deploy compatible backend and schema together after independent review, with rollback backup. Preserve the existing presentation environment until explicit approval.
