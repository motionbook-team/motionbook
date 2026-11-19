-- Previously uploaded standalone videos required an extra publish action.
-- Package members keep their draft status and are published only with their package.
UPDATE reference_videos AS video
SET publication_status = 'PUBLISHED', updated_at = now()
WHERE video.publication_status = 'DRAFT'
  AND video.hidden = false
  AND NOT EXISTS (
    SELECT 1 FROM video_package_items AS item
    WHERE item.reference_id = video.reference_id
  );
