-- Distinguish valid video processing with no reliable similarity from system failures.
-- Preserve all existing jobs and terminal state history.
ALTER TABLE analysis_jobs
    DROP CONSTRAINT analysis_jobs_status_check;
ALTER TABLE analysis_jobs
    ADD CONSTRAINT analysis_jobs_status_check
    CHECK (status IN ('QUEUED', 'EXTRACTING', 'COMPARING',
                     'COMPLETED', 'FAILED', 'NOT_COMPARABLE'));
