-- Service B owns analysis requests and execution status.
-- Service C may reference analysis_jobs.analysis_id from its result table.
CREATE TABLE analysis_jobs (
    analysis_id UUID PRIMARY KEY,
    reference_id UUID REFERENCES reference_videos(reference_id) ON DELETE SET NULL,
    upload_id UUID NOT NULL REFERENCES user_video_uploads(upload_id),
    user_id UUID,
    status VARCHAR(20) NOT NULL DEFAULT 'QUEUED'
        CHECK (status IN ('QUEUED', 'EXTRACTING', 'COMPARING', 'COMPLETED', 'FAILED')),
    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    error_code VARCHAR(64),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ
);

-- Account registration is not implemented yet. Add the user FK when it exists.
CREATE INDEX idx_analysis_jobs_user_created ON analysis_jobs (user_id, created_at DESC)
    WHERE user_id IS NOT NULL;
CREATE INDEX idx_analysis_jobs_reference ON analysis_jobs (reference_id);
CREATE INDEX idx_analysis_jobs_upload ON analysis_jobs (upload_id);
CREATE INDEX idx_analysis_jobs_status_created ON analysis_jobs (status, created_at);
