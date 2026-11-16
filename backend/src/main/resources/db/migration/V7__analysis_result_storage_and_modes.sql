-- Add analysis modes and integration result storage, without rewriting existing tables.
ALTER TABLE analysis_jobs ADD COLUMN analysis_mode VARCHAR(24) NOT NULL DEFAULT 'COMMON_COMPARISON'
  CHECK (analysis_mode IN ('COMMON_COMPARISON', 'PRECISION'));

CREATE TABLE motionbook_analysis_results (
  analysis_id UUID PRIMARY KEY REFERENCES analysis_jobs(analysis_id) ON DELETE CASCADE,
  exercise_id VARCHAR(32),
  score DOUBLE PRECISION NOT NULL CHECK (score >= 0 AND score <= 100),
  feedback_json TEXT NOT NULL,
  squat_details_json TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
