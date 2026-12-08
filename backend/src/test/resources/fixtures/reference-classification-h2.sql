-- Final classification schema created directly. YOLO video readiness remains independent.
-- Administrator-reviewed exercise identities; existing reference videos are preserved.
CREATE TABLE reference_classifications (
    reference_id UUID PRIMARY KEY REFERENCES reference_videos(reference_id) ON DELETE CASCADE,
    raw_exercise_name VARCHAR(80) NOT NULL CHECK (length(trim(raw_exercise_name)) > 0),
    family_code VARCHAR(16),
    display_name VARCHAR(80),
    review_status VARCHAR(24) NOT NULL DEFAULT 'PENDING'
        CHECK (review_status IN ('PENDING', 'CLASSIFIED')),
    review_note VARCHAR(1000),
    reviewed_by UUID,
    reviewed_at TIMESTAMPTZ,
    version INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reference_classifications_status
    ON reference_classifications(review_status, updated_at);
CREATE INDEX idx_reference_classifications_classified
    ON reference_classifications(review_status, family_code, display_name);

CREATE TABLE reference_classification_history (
    event_id UUID PRIMARY KEY,
    reference_id UUID NOT NULL REFERENCES reference_videos(reference_id) ON DELETE CASCADE,
    actor_id UUID NOT NULL,
    old_status VARCHAR(24) NOT NULL,
    new_status VARCHAR(24) NOT NULL,
    old_raw_name VARCHAR(80) NOT NULL,
    new_raw_name VARCHAR(80) NOT NULL,
    old_family_code VARCHAR(16),
    new_family_code VARCHAR(16),
    old_display_name VARCHAR(80),
    new_display_name VARCHAR(80),
    reason VARCHAR(1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reference_classification_history_reference
    ON reference_classification_history(reference_id, created_at DESC);

-- Existing uploads are never automatically approved by this migration.
INSERT INTO reference_classifications(reference_id, raw_exercise_name)
SELECT v.reference_id,
       left(COALESCE(e.name, NULLIF(trim(v.exercise_id), ''), v.title), 80)
FROM reference_videos v
LEFT JOIN reference_exercises e ON e.exercise_id = v.exercise_id;

-- AI recommendation fields belong to the classification record.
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

-- Existing videos are not auto-classified by registration.
UPDATE reference_videos v
SET exercise_id = NULL
FROM reference_classifications c
WHERE c.reference_id = v.reference_id
  AND c.review_status = 'PENDING';
