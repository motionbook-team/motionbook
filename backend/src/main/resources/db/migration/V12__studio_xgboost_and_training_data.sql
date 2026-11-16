-- Studio inference remains independent of expert/user reference comparison.
ALTER TABLE analysis_jobs DROP CONSTRAINT IF EXISTS analysis_jobs_analysis_mode_check;
ALTER TABLE analysis_jobs ADD CONSTRAINT analysis_jobs_analysis_mode_check
    CHECK (analysis_mode IN ('COMMON_COMPARISON', 'PRECISION', 'MODEL_INFERENCE'));

CREATE TABLE motionbook_model_results (
    analysis_id UUID PRIMARY KEY REFERENCES analysis_jobs(analysis_id) ON DELETE CASCADE,
    exercise_id VARCHAR(32) NOT NULL,
    model_family VARCHAR(24) NOT NULL CHECK (model_family = 'XGBOOST'),
    model_version VARCHAR(100) NOT NULL,
    feature_schema VARCHAR(80) NOT NULL,
    predicted_label VARCHAR(64) NOT NULL,
    confidence DOUBLE PRECISION NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
    pose_quality DOUBLE PRECISION NOT NULL CHECK (pose_quality >= 0 AND pose_quality <= 1),
    feedback_json TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Future RAG-to-training bridge: only reviewed, appropriately consented
-- pose samples may enter a training dataset. Gemini vectors are not features.
CREATE TABLE motion_training_samples (
    sample_id UUID PRIMARY KEY,
    reference_id UUID REFERENCES reference_videos(reference_id) ON DELETE SET NULL,
    upload_id UUID REFERENCES user_video_uploads(upload_id) ON DELETE SET NULL,
    exercise_id VARCHAR(32) NOT NULL,
    subject_key VARCHAR(100) NOT NULL,
    camera_view VARCHAR(24) NOT NULL,
    pose_path TEXT NOT NULL,
    pose_schema_version INTEGER NOT NULL,
    source_kind VARCHAR(24) NOT NULL CHECK (source_kind IN ('EXPERT', 'CONSENTED_USER')),
    consent_recorded_at TIMESTAMPTZ,
    posture_label VARCHAR(64),
    review_status VARCHAR(24) NOT NULL DEFAULT 'PENDING'
        CHECK (review_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (source_kind <> 'CONSENTED_USER' OR consent_recorded_at IS NOT NULL),
    CHECK (review_status <> 'APPROVED' OR
           (posture_label IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE INDEX idx_motion_training_samples_ready
    ON motion_training_samples(exercise_id, posture_label)
    WHERE review_status = 'APPROVED';
