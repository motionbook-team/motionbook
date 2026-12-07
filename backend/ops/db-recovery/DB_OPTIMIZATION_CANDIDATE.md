# DB optimization candidate: package membership consolidation

Date: 2026-12-07. Candidate only; no approval to merge into remote main is implied.

## Scope and implementation
Baseline: recovered V27 database (full received V26 backup plus tested recovery and Spring startup).
Candidate: separate V28 migration, separate branch and database, independently copied upload storage.
Service physical tables: 25 -> 24 (Flyway history excluded).
The 34 duplicate package membership rows are consolidated into the existing 49 product-video relationships, retaining every ordering value.
The legacy package membership name is retained as a read-only compatibility view; package writes now insert/delete the canonical relationship only.
Package metadata, product IDs, existing ownership, purchases and payments remain unchanged. The migration refuses inconsistent membership or ordering and uses Flyway transactional execution.
The view does not itself enforce that all future package rows have non-null ordering outside the service write path; a database-level invariant is a further improvement candidate.

## Verification
- V28 applied and Spring Boot started successfully; Flyway 28 validated.
- All 26 baseline table datasets compared using row counts and ordered JSON row MD5 fingerprints. Candidate product_videos projected without the new sort_order column, Flyway history filtered to V1-V27, old package membership compared through its view. Zero differences.
- 315 storage files copied; zero SHA-256 differences after startup.
- 49 product links, 34 package links, 8 purchases, 30 payment orders, 24 analysis jobs, 20 results preserved.
- No package membership with null ordering and no ordered standalone link at the time of comparison.
- Physical row order of unordered product references can change; package display ordering and KakaoPay snapshot reference ordering are explicitly sorted in existing code.
- Six focused unit tests passed.
- PostgreSQL integration suites: 135 tests, 134 passed, 1 failed, 0 errors, 0 skipped. Package tests 2/2, KakaoPay 51/51 (fake payment gateway), purchase API 12/12, seller tests 30/30, product write qualification 39/40.
- The single failure (activeAdminCanManageOtherSellerWithoutRequiringSellerQualification, expected AuthFailure but actual ApiException) was reproduced on the unchanged V27 baseline in a separate test DB. It is not a newly introduced failure. Do not claim all tests passed.
- No live external payment or new real AI inference executed. Full domain comparison, analysis/PLANK regression, further table consolidation and independent review remain open.
- No source DB, shared presentation environment or remote main changes.

## Next candidates
Compare package metadata consolidation without duplicating single-video metadata; verify exact timestamps and seller ownership before dropping any physical table. Evaluate analysis result consolidation separately, preserving result contracts and linked evidence. Review unused research tables before removal.
