-- The planned training bridge has no current runtime reader/writer.
-- Refuse any data loss on databases that may have started collecting samples.
DO $$
BEGIN
    IF EXISTS(SELECT 1 FROM motion_training_samples) THEN
        RAISE EXCEPTION 'Training samples exist; archive/migrate them before removing this unused table';
    END IF;
END $$;
DROP TABLE motion_training_samples;
