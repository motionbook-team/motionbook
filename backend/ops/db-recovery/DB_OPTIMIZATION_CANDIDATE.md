# DB optimization candidate: completed V28-V31

Date: 2026-12-07 (KST). Local isolated candidate; not authorization to merge or push main.

## Result
- Baseline: recovered V27, derived from full V26 backup. Candidate: V31, separate branch, database and upload directory.
- Physical service tables: 25 -> 21; columns: 227 -> 206 (excluding Flyway history and compatibility views).
- V28: consolidate 34 duplicate package membership rows into 49 canonical product-video relationships; preserve ordering.
- V29: consolidate package metadata into products; preserve original metadata, identities and timestamps; standalone products do not duplicate metadata.
- V30: consolidate model results into analysis results with distinct result contracts; preserve existing model rows and model read/write semantics.
- V31: remove unused motion_training_samples only if empty; nonempty data is protected by a migration guard.
- Three compatibility views preserve the legacy read interfaces without three physical tables.

## Validation
- Flyway V28-V31 applied successfully; V31 candidate started normally. All existing V27 data comparisons and migrated projections matched, including package membership and metadata, analysis results and purchases.
- All 315 source upload files independently copied and SHA-256 verified: zero differences. Source DB, source uploads, presentation environment and remote main unchanged.
- Positive model and PLANK observation fixtures tested in isolated migration test DB; legacy and consolidated storage/read paths verified. Real historical model results were empty in the received snapshot.
- Default backend suite: 260 tests discovered, 143 executed successfully, 117 environment-gated skips, 0 failures/errors.
- Explicit regression runs: 163 commerce/payment/product tests, 26 auth/history/profile tests, 1 consolidation test; 187 passes and 3 failures. All 3 failures reproduced on unchanged V27 baseline (admin product qualification, expert application purchase status and admin ownership exception); no new failures observed in these runs.
- No live external payment or fresh real AI inference performed. Existing package membership ordering invariant is enforced by the application write path; direct out-of-band writes are not a supported interface.
- This is a validated local candidate, not a production deployment. Independent review and release authorization remain pending.
