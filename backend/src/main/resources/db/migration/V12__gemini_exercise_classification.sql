-- Gemini suggestions are stored separately from administrator-approved exercise identities.
-- Keep each column addition separate for PostgreSQL and the H2-based review tests.
ALTER TABLE reference_classifications
    ADD COLUMN ai_status VARCHAR(24) NOT NULL DEFAULT 'NOT_STARTED'
        CHECK (ai_status IN ('NOT_STARTED', 'PROCESSING', 'COMPLETED', 'FAILED'));
ALTER TABLE reference_classifications ADD COLUMN ai_family_code VARCHAR(16);
ALTER TABLE reference_classifications ADD COLUMN ai_new_family_name VARCHAR(80);
ALTER TABLE reference_classifications ADD COLUMN ai_exercise_name VARCHAR(80);
ALTER TABLE reference_classifications ADD COLUMN ai_equipment VARCHAR(80);
ALTER TABLE reference_classifications ADD COLUMN ai_confidence NUMERIC(5,4)
    CHECK (ai_confidence IS NULL OR (ai_confidence >= 0 AND ai_confidence <= 1));
ALTER TABLE reference_classifications ADD COLUMN ai_visual_evidence VARCHAR(1000);
ALTER TABLE reference_classifications ADD COLUMN ai_movement_summary VARCHAR(1500);
ALTER TABLE reference_classifications ADD COLUMN ai_model VARCHAR(80);
ALTER TABLE reference_classifications ADD COLUMN ai_error VARCHAR(500);
ALTER TABLE reference_classifications ADD COLUMN ai_analyzed_at TIMESTAMPTZ;

CREATE INDEX idx_reference_classifications_ai_status
    ON reference_classifications(ai_status, updated_at);
