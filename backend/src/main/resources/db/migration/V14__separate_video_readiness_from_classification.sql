-- Video readiness is controlled by YOLO only. Admins assign database taxonomy separately.
ALTER TABLE reference_videos
    ALTER COLUMN exercise_id DROP NOT NULL;

ALTER TABLE reference_classifications
    DROP CONSTRAINT IF EXISTS reference_classifications_review_status_check;

UPDATE reference_classifications
SET review_status = CASE
    WHEN family_code IS NOT NULL AND display_name IS NOT NULL THEN 'CLASSIFIED'
    ELSE 'PENDING'
END;

UPDATE reference_classification_history
SET old_status = CASE WHEN old_status = 'APPROVED' THEN 'CLASSIFIED' ELSE 'PENDING' END,
    new_status = CASE WHEN new_status = 'APPROVED' THEN 'CLASSIFIED' ELSE 'PENDING' END;

UPDATE reference_videos v
SET exercise_id = NULL
FROM reference_classifications c
WHERE c.reference_id = v.reference_id
  AND c.review_status = 'PENDING';

ALTER TABLE reference_classifications
    ADD CONSTRAINT reference_classifications_review_status_check
    CHECK (review_status IN ('PENDING', 'CLASSIFIED'));

DROP INDEX IF EXISTS idx_reference_classifications_approved;
CREATE INDEX idx_reference_classifications_classified
    ON reference_classifications(review_status, family_code, display_name);
