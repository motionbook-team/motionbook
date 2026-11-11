-- Keep the three supported exercise types for legacy catalogue routes, but
-- let new pose-based reference videos exist without a hardcoded exercise code.
ALTER TABLE reference_videos ALTER COLUMN exercise_id DROP NOT NULL;
ALTER TABLE reference_videos ADD COLUMN pose_error TEXT;
