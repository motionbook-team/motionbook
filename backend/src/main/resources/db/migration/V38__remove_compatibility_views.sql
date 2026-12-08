-- Remove the temporary compatibility layer after all application queries use the 14 consolidated tables.
DROP VIEW IF EXISTS motionbook_model_results;
DROP VIEW IF EXISTS motionbook_analysis_results;
DROP VIEW IF EXISTS expert_public_profiles;
DROP VIEW IF EXISTS expert_qualifications;
DROP VIEW IF EXISTS reference_classifications;
DROP VIEW IF EXISTS reference_motion_embeddings;
DROP VIEW IF EXISTS reference_comments;
DROP VIEW IF EXISTS reference_reviews;
DROP VIEW IF EXISTS reference_likes;
DROP VIEW IF EXISTS video_package_items;
DROP VIEW IF EXISTS video_packages;

DROP FUNCTION IF EXISTS insert_expert_public_profiles_merged();
DROP FUNCTION IF EXISTS delete_expert_public_profiles_merged();
DROP FUNCTION IF EXISTS insert_expert_qualifications_merged();
DROP FUNCTION IF EXISTS delete_expert_qualifications_merged();
DROP FUNCTION IF EXISTS insert_reference_classifications_merged();
DROP FUNCTION IF EXISTS delete_reference_classifications_merged();
DROP FUNCTION IF EXISTS insert_reference_motion_embeddings_merged();
DROP FUNCTION IF EXISTS delete_reference_motion_embeddings_merged();
DROP FUNCTION IF EXISTS insert_motionbook_analysis_results_merged();
DROP FUNCTION IF EXISTS delete_motionbook_analysis_results_merged();
DROP FUNCTION IF EXISTS insert_reference_feedback_compat();

DO $$
DECLARE
    application_tables integer;
    compatibility_views integer;
BEGIN
    SELECT count(*) INTO application_tables
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name <> 'flyway_schema_history';

    SELECT count(*) INTO compatibility_views
    FROM information_schema.views
    WHERE table_schema = 'public'
      AND table_name IN (
        'expert_public_profiles', 'expert_qualifications',
        'motionbook_analysis_results', 'motionbook_model_results',
        'reference_classifications', 'reference_comments',
        'reference_likes', 'reference_motion_embeddings',
        'reference_reviews', 'video_package_items', 'video_packages'
      );

    IF application_tables <> 14 THEN
        RAISE EXCEPTION 'Expected 14 consolidated application tables, found %', application_tables;
    END IF;
    IF compatibility_views <> 0 THEN
        RAISE EXCEPTION 'Compatibility views remain after consolidation: %', compatibility_views;
    END IF;
END $$;
