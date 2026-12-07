-- Preserve scored/observation columns and their original constraints.
-- Model results have their own discriminator and retain the original typed fields.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM motionbook_model_results m JOIN motionbook_analysis_results a USING(analysis_id))
    THEN RAISE EXCEPTION 'Result IDs overlap; refusing consolidation'; END IF;
    IF EXISTS (SELECT 1 FROM motionbook_model_results m JOIN analysis_jobs j USING(analysis_id)
               WHERE j.analysis_mode <> 'MODEL_INFERENCE')
    THEN RAISE EXCEPTION 'Model result mode mismatch'; END IF;
END $$;
ALTER TABLE motionbook_analysis_results
    ADD COLUMN model_family varchar(24),
    ADD COLUMN model_version varchar(100),
    ADD COLUMN feature_schema varchar(80),
    ADD COLUMN predicted_label varchar(64),
    ADD COLUMN confidence double precision,
    ADD COLUMN pose_quality double precision;
ALTER TABLE motionbook_analysis_results
    DROP CONSTRAINT motionbook_analysis_results_result_kind_check,
    DROP CONSTRAINT motionbook_analysis_results_result_kind_score_check;
ALTER TABLE motionbook_analysis_results ADD CONSTRAINT motionbook_analysis_results_result_kind_check
    CHECK (result_kind IN ('SCORED','OBSERVATION','MODEL_INFERENCE'));
ALTER TABLE motionbook_analysis_results ADD CONSTRAINT motionbook_analysis_results_result_kind_score_check CHECK (
    (result_kind='SCORED' AND score IS NOT NULL AND plank_details_json IS NULL)
    OR (result_kind='OBSERVATION' AND exercise_id IS NOT NULL AND exercise_id='PLANK' AND score IS NULL AND plank_details_json IS NOT NULL)
    OR (result_kind='MODEL_INFERENCE' AND score IS NULL AND squat_details_json IS NULL AND plank_details_json IS NULL)
);
ALTER TABLE motionbook_analysis_results ADD CONSTRAINT motionbook_analysis_results_model_fields_check CHECK (
    (result_kind <> 'MODEL_INFERENCE' AND model_family IS NULL AND model_version IS NULL
     AND feature_schema IS NULL AND predicted_label IS NULL AND confidence IS NULL AND pose_quality IS NULL)
    OR (result_kind='MODEL_INFERENCE' AND exercise_id IS NOT NULL AND model_family IS NOT NULL AND model_family='XGBOOST'
        AND model_version IS NOT NULL AND feature_schema IS NOT NULL AND predicted_label IS NOT NULL
        AND confidence IS NOT NULL AND confidence>=0 AND confidence<=1
        AND pose_quality IS NOT NULL AND pose_quality>=0 AND pose_quality<=1)
);
INSERT INTO motionbook_analysis_results(analysis_id,exercise_id,feedback_json,created_at,result_kind,algorithm_version,
    model_family,model_version,feature_schema,predicted_label,confidence,pose_quality)
SELECT analysis_id,exercise_id,feedback_json,created_at,'MODEL_INFERENCE',model_version,
    model_family,model_version,feature_schema,predicted_label,confidence,pose_quality FROM motionbook_model_results;
DO $$
BEGIN
    IF EXISTS (
      SELECT analysis_id,exercise_id,model_family,model_version,feature_schema,predicted_label,confidence,pose_quality,feedback_json,created_at FROM motionbook_model_results
      EXCEPT SELECT analysis_id,exercise_id,model_family,model_version,feature_schema,predicted_label,confidence,pose_quality,feedback_json,created_at
      FROM motionbook_analysis_results WHERE result_kind='MODEL_INFERENCE'
    ) OR (SELECT count(*) FROM motionbook_model_results) <> (SELECT count(*) FROM motionbook_analysis_results WHERE result_kind='MODEL_INFERENCE')
    THEN RAISE EXCEPTION 'Model result migration mismatch'; END IF;
END $$;
DROP TABLE motionbook_model_results;
CREATE VIEW motionbook_model_results AS
SELECT analysis_id,exercise_id,model_family,model_version,feature_schema,predicted_label,confidence,pose_quality,feedback_json,created_at
FROM motionbook_analysis_results WHERE result_kind='MODEL_INFERENCE' WITH LOCAL CHECK OPTION;
