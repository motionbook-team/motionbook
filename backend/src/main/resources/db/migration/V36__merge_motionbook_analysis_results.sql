-- Consolidate optional one-to-one motionbook_analysis_results into its owning analysis_jobs row.
DROP VIEW motionbook_model_results;
ALTER TABLE analysis_jobs
    ADD COLUMN result_exercise_id varchar(32),
    ADD COLUMN result_score double precision,
    ADD COLUMN result_feedback_json text,
    ADD COLUMN result_squat_details_json text,
    ADD COLUMN result_created_at timestamptz,
    ADD COLUMN result_result_kind varchar(16),
    ADD COLUMN result_result_schema_version integer,
    ADD COLUMN result_algorithm_version varchar(160),
    ADD COLUMN result_plank_details_json jsonb,
    ADD COLUMN result_artifacts_json jsonb,
    ADD COLUMN result_model_family varchar(24),
    ADD COLUMN result_model_version varchar(100),
    ADD COLUMN result_feature_schema varchar(80),
    ADD COLUMN result_predicted_label varchar(64),
    ADD COLUMN result_confidence double precision,
    ADD COLUMN result_pose_quality double precision;
UPDATE analysis_jobs p SET result_exercise_id=s.exercise_id, result_score=s.score, result_feedback_json=s.feedback_json, result_squat_details_json=s.squat_details_json, result_created_at=s.created_at, result_result_kind=s.result_kind, result_result_schema_version=s.result_schema_version, result_algorithm_version=s.algorithm_version, result_plank_details_json=s.plank_details_json, result_artifacts_json=s.artifacts_json, result_model_family=s.model_family, result_model_version=s.model_version, result_feature_schema=s.feature_schema, result_predicted_label=s.predicted_label, result_confidence=s.confidence, result_pose_quality=s.pose_quality FROM motionbook_analysis_results s WHERE s.analysis_id=p.analysis_id;
ALTER TABLE analysis_jobs ADD CONSTRAINT motionbook_analysis_results_presence_check CHECK ((result_exercise_id IS NULL AND result_score IS NULL AND result_feedback_json IS NULL AND result_squat_details_json IS NULL AND result_created_at IS NULL AND result_result_kind IS NULL AND result_result_schema_version IS NULL AND result_algorithm_version IS NULL AND result_plank_details_json IS NULL AND result_artifacts_json IS NULL AND result_model_family IS NULL AND result_model_version IS NULL AND result_feature_schema IS NULL AND result_predicted_label IS NULL AND result_confidence IS NULL AND result_pose_quality IS NULL) OR (result_feedback_json IS NOT NULL AND result_created_at IS NOT NULL AND result_result_kind IS NOT NULL AND result_result_schema_version IS NOT NULL AND result_algorithm_version IS NOT NULL AND result_artifacts_json IS NOT NULL));
ALTER TABLE analysis_jobs ADD CONSTRAINT motionbook_analysis_results_merged_check_1 CHECK (result_feedback_json IS NULL OR (jsonb_typeof(result_artifacts_json)='array'));
ALTER TABLE analysis_jobs ADD CONSTRAINT motionbook_analysis_results_merged_check_2 CHECK (result_feedback_json IS NULL OR (result_result_kind IN ('SCORED','OBSERVATION','MODEL_INFERENCE')));
ALTER TABLE analysis_jobs ADD CONSTRAINT motionbook_analysis_results_merged_check_3 CHECK (result_feedback_json IS NULL OR (result_result_schema_version>0));
ALTER TABLE analysis_jobs ADD CONSTRAINT motionbook_analysis_results_merged_check_4 CHECK (result_feedback_json IS NULL OR (result_score BETWEEN 0 AND 100));
ALTER TABLE analysis_jobs ADD CONSTRAINT motionbook_analysis_results_merged_check_5 CHECK (result_feedback_json IS NULL OR ((result_result_kind='SCORED' AND result_score IS NOT NULL AND result_plank_details_json IS NULL) OR (result_result_kind='OBSERVATION' AND result_exercise_id IS NOT NULL AND result_exercise_id='PLANK' AND result_score IS NULL AND result_plank_details_json IS NOT NULL) OR (result_result_kind='MODEL_INFERENCE' AND result_score IS NULL AND result_squat_details_json IS NULL AND result_plank_details_json IS NULL)));
ALTER TABLE analysis_jobs ADD CONSTRAINT motionbook_analysis_results_merged_check_6 CHECK (result_feedback_json IS NULL OR ((result_result_kind<>'MODEL_INFERENCE' AND result_model_family IS NULL AND result_model_version IS NULL AND result_feature_schema IS NULL AND result_predicted_label IS NULL AND result_confidence IS NULL AND result_pose_quality IS NULL) OR (result_result_kind='MODEL_INFERENCE' AND result_exercise_id IS NOT NULL AND result_model_family IS NOT NULL AND result_model_family='XGBOOST' AND result_model_version IS NOT NULL AND result_feature_schema IS NOT NULL AND result_predicted_label IS NOT NULL AND result_confidence IS NOT NULL AND result_confidence BETWEEN 0 AND 1 AND result_pose_quality IS NOT NULL AND result_pose_quality BETWEEN 0 AND 1)));
DO $$
BEGIN
 IF EXISTS (SELECT analysis_id, exercise_id, score, feedback_json, squat_details_json, created_at, result_kind, result_schema_version, algorithm_version, plank_details_json, artifacts_json, model_family, model_version, feature_schema, predicted_label, confidence, pose_quality FROM motionbook_analysis_results EXCEPT SELECT analysis_id, result_exercise_id, result_score, result_feedback_json, result_squat_details_json, result_created_at, result_result_kind, result_result_schema_version, result_algorithm_version, result_plank_details_json, result_artifacts_json, result_model_family, result_model_version, result_feature_schema, result_predicted_label, result_confidence, result_pose_quality FROM analysis_jobs WHERE result_feedback_json IS NOT NULL)
 OR (SELECT count(*) FROM motionbook_analysis_results)<>(SELECT count(*) FROM analysis_jobs WHERE result_feedback_json IS NOT NULL)
 THEN RAISE EXCEPTION 'motionbook_analysis_results migration mismatch'; END IF;
END $$;
DROP TABLE motionbook_analysis_results;
CREATE VIEW motionbook_analysis_results AS SELECT analysis_id, result_exercise_id AS exercise_id, result_score AS score, result_feedback_json AS feedback_json, result_squat_details_json AS squat_details_json, result_created_at AS created_at, result_result_kind AS result_kind, result_result_schema_version AS result_schema_version, result_algorithm_version AS algorithm_version, result_plank_details_json AS plank_details_json, result_artifacts_json AS artifacts_json, result_model_family AS model_family, result_model_version AS model_version, result_feature_schema AS feature_schema, result_predicted_label AS predicted_label, result_confidence AS confidence, result_pose_quality AS pose_quality FROM analysis_jobs WHERE result_feedback_json IS NOT NULL WITH LOCAL CHECK OPTION;
ALTER VIEW motionbook_analysis_results ALTER COLUMN created_at SET DEFAULT now();
ALTER VIEW motionbook_analysis_results ALTER COLUMN result_kind SET DEFAULT 'SCORED';
ALTER VIEW motionbook_analysis_results ALTER COLUMN result_schema_version SET DEFAULT 1;
ALTER VIEW motionbook_analysis_results ALTER COLUMN algorithm_version SET DEFAULT 'legacy-scored-v1';
ALTER VIEW motionbook_analysis_results ALTER COLUMN artifacts_json SET DEFAULT '[]'::jsonb;
CREATE FUNCTION insert_motionbook_analysis_results_merged() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE analysis_jobs SET result_exercise_id=NEW.exercise_id, result_score=NEW.score, result_feedback_json=NEW.feedback_json, result_squat_details_json=NEW.squat_details_json, result_created_at=NEW.created_at, result_result_kind=NEW.result_kind, result_result_schema_version=NEW.result_schema_version, result_algorithm_version=NEW.algorithm_version, result_plank_details_json=NEW.plank_details_json, result_artifacts_json=NEW.artifacts_json, result_model_family=NEW.model_family, result_model_version=NEW.model_version, result_feature_schema=NEW.feature_schema, result_predicted_label=NEW.predicted_label, result_confidence=NEW.confidence, result_pose_quality=NEW.pose_quality WHERE analysis_id=NEW.analysis_id AND result_feedback_json IS NULL;
 IF NOT FOUND THEN
   IF EXISTS(SELECT 1 FROM analysis_jobs WHERE analysis_id=NEW.analysis_id) THEN
     RAISE EXCEPTION 'Duplicate motionbook_analysis_results' USING ERRCODE='23505';
   ELSE RAISE EXCEPTION 'Missing analysis_jobs owner' USING ERRCODE='23503'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER insert_motionbook_analysis_results_merged INSTEAD OF INSERT ON motionbook_analysis_results FOR EACH ROW EXECUTE FUNCTION insert_motionbook_analysis_results_merged();
CREATE FUNCTION delete_motionbook_analysis_results_merged() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE analysis_jobs SET result_exercise_id=NULL, result_score=NULL, result_feedback_json=NULL, result_squat_details_json=NULL, result_created_at=NULL, result_result_kind=NULL, result_result_schema_version=NULL, result_algorithm_version=NULL, result_plank_details_json=NULL, result_artifacts_json=NULL, result_model_family=NULL, result_model_version=NULL, result_feature_schema=NULL, result_predicted_label=NULL, result_confidence=NULL, result_pose_quality=NULL WHERE analysis_id=OLD.analysis_id AND result_feedback_json IS NOT NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER delete_motionbook_analysis_results_merged INSTEAD OF DELETE ON motionbook_analysis_results FOR EACH ROW EXECUTE FUNCTION delete_motionbook_analysis_results_merged();
CREATE INDEX idx_motionbook_analysis_results_kind_created ON analysis_jobs(result_result_kind,result_created_at DESC) WHERE result_feedback_json IS NOT NULL;
CREATE VIEW motionbook_model_results AS SELECT analysis_id,exercise_id,model_family,model_version,feature_schema,predicted_label,confidence,pose_quality,feedback_json,created_at FROM motionbook_analysis_results WHERE result_kind='MODEL_INFERENCE';
