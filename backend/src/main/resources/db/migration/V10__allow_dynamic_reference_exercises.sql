-- Expand expert reference taxonomy; do not change user upload constraints.
ALTER TABLE reference_videos DROP CONSTRAINT IF EXISTS reference_videos_exercise_id_check;
ALTER TABLE reference_videos ADD CONSTRAINT reference_videos_exercise_id_not_blank
    CHECK (exercise_id IS NULL OR length(trim(exercise_id)) > 0);
