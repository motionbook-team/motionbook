ALTER TABLE motionbook_analysis_results
    ALTER COLUMN score DROP NOT NULL;

ALTER TABLE motionbook_analysis_results
    ADD COLUMN result_kind VARCHAR(16) NOT NULL DEFAULT 'SCORED'
        CHECK (result_kind IN ('SCORED', 'OBSERVATION')),
    ADD COLUMN result_schema_version INTEGER NOT NULL DEFAULT 1
        CHECK (result_schema_version > 0),
    ADD COLUMN algorithm_version VARCHAR(160) NOT NULL DEFAULT 'legacy-scored-v1',
    ADD COLUMN plank_details_json JSONB,
    ADD COLUMN artifacts_json JSONB NOT NULL DEFAULT '[]'::jsonb
        CHECK (jsonb_typeof(artifacts_json) = 'array');

ALTER TABLE motionbook_analysis_results
    ADD CONSTRAINT motionbook_analysis_results_result_kind_score_check
    CHECK (
        (result_kind = 'SCORED' AND score IS NOT NULL AND plank_details_json IS NULL)
        OR
        (result_kind = 'OBSERVATION' AND exercise_id = 'PLANK'
            AND score IS NULL AND plank_details_json IS NOT NULL)
    );

CREATE INDEX idx_motionbook_analysis_results_kind_created
    ON motionbook_analysis_results (result_kind, created_at DESC);
