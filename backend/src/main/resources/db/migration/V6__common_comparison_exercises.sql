-- Generic comparisons can use a reference with no hard-coded exercise category.
-- Keep legacy category values valid, but allow future reference categories.
ALTER TABLE reference_videos DROP CONSTRAINT IF EXISTS reference_videos_exercise_id_check;
ALTER TABLE user_video_uploads DROP CONSTRAINT IF EXISTS user_video_uploads_exercise_id_check;
ALTER TABLE user_video_uploads ALTER COLUMN exercise_id DROP NOT NULL;

-- Reject nonblank dynamically named exercise codes, while allowing NULL.
ALTER TABLE reference_videos ADD CONSTRAINT reference_videos_exercise_id_not_blank
    CHECK (exercise_id IS NULL OR length(trim(exercise_id)) > 0);
