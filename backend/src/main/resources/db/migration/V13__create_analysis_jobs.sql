-- MotionBook consolidated schema: analysis_jobs

CREATE TABLE analysis_jobs (
    analysis_id uuid NOT NULL,
    reference_id uuid,
    upload_id uuid NOT NULL,
    user_id uuid,
    status character varying(20) DEFAULT 'QUEUED'::character varying NOT NULL,
    attempt_count integer DEFAULT 0 NOT NULL,
    error_code character varying(64),
    error_message text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    started_at timestamp with time zone,
    finished_at timestamp with time zone,
    analysis_mode character varying(24) DEFAULT 'COMMON_COMPARISON'::character varying NOT NULL,
    result_exercise_id character varying(32),
    result_score double precision,
    result_feedback_json text,
    result_squat_details_json text,
    result_created_at timestamp with time zone,
    result_result_kind character varying(16),
    result_result_schema_version integer,
    result_algorithm_version character varying(160),
    result_plank_details_json jsonb,
    result_artifacts_json jsonb,
    result_model_family character varying(24),
    result_model_version character varying(100),
    result_feature_schema character varying(80),
    result_predicted_label character varying(64),
    result_confidence double precision,
    result_pose_quality double precision,
    CONSTRAINT analysis_jobs_analysis_mode_check CHECK (((analysis_mode)::text = ANY (ARRAY[('COMMON_COMPARISON'::character varying)::text, ('PRECISION'::character varying)::text, ('MODEL_INFERENCE'::character varying)::text]))),
    CONSTRAINT analysis_jobs_attempt_count_check CHECK ((attempt_count >= 0)),
    CONSTRAINT analysis_jobs_status_check CHECK (((status)::text = ANY (ARRAY[('QUEUED'::character varying)::text, ('EXTRACTING'::character varying)::text, ('COMPARING'::character varying)::text, ('COMPLETED'::character varying)::text, ('FAILED'::character varying)::text, ('NOT_COMPARABLE'::character varying)::text]))),
    CONSTRAINT motionbook_analysis_results_merged_check_1 CHECK (((result_feedback_json IS NULL) OR (jsonb_typeof(result_artifacts_json) = 'array'::text))),
    CONSTRAINT motionbook_analysis_results_merged_check_2 CHECK (((result_feedback_json IS NULL) OR ((result_result_kind)::text = ANY (ARRAY[('SCORED'::character varying)::text, ('OBSERVATION'::character varying)::text, ('MODEL_INFERENCE'::character varying)::text])))),
    CONSTRAINT motionbook_analysis_results_merged_check_3 CHECK (((result_feedback_json IS NULL) OR (result_result_schema_version > 0))),
    CONSTRAINT motionbook_analysis_results_merged_check_4 CHECK (((result_feedback_json IS NULL) OR ((result_score >= (0)::double precision) AND (result_score <= (100)::double precision)))),
    CONSTRAINT motionbook_analysis_results_merged_check_5 CHECK (((result_feedback_json IS NULL) OR ((((result_result_kind)::text = 'SCORED'::text) AND (result_score IS NOT NULL) AND (result_plank_details_json IS NULL)) OR (((result_result_kind)::text = 'OBSERVATION'::text) AND (result_exercise_id IS NOT NULL) AND ((result_exercise_id)::text = 'PLANK'::text) AND (result_score IS NULL) AND (result_plank_details_json IS NOT NULL)) OR (((result_result_kind)::text = 'MODEL_INFERENCE'::text) AND (result_score IS NULL) AND (result_squat_details_json IS NULL) AND (result_plank_details_json IS NULL))))),
    CONSTRAINT motionbook_analysis_results_merged_check_6 CHECK (((result_feedback_json IS NULL) OR ((((result_result_kind)::text <> 'MODEL_INFERENCE'::text) AND (result_model_family IS NULL) AND (result_model_version IS NULL) AND (result_feature_schema IS NULL) AND (result_predicted_label IS NULL) AND (result_confidence IS NULL) AND (result_pose_quality IS NULL)) OR (((result_result_kind)::text = 'MODEL_INFERENCE'::text) AND (result_exercise_id IS NOT NULL) AND (result_model_family IS NOT NULL) AND ((result_model_family)::text = 'XGBOOST'::text) AND (result_model_version IS NOT NULL) AND (result_feature_schema IS NOT NULL) AND (result_predicted_label IS NOT NULL) AND (result_confidence IS NOT NULL) AND ((result_confidence >= (0)::double precision) AND (result_confidence <= (1)::double precision)) AND (result_pose_quality IS NOT NULL) AND ((result_pose_quality >= (0)::double precision) AND (result_pose_quality <= (1)::double precision)))))),
    CONSTRAINT motionbook_analysis_results_presence_check CHECK ((((result_exercise_id IS NULL) AND (result_score IS NULL) AND (result_feedback_json IS NULL) AND (result_squat_details_json IS NULL) AND (result_created_at IS NULL) AND (result_result_kind IS NULL) AND (result_result_schema_version IS NULL) AND (result_algorithm_version IS NULL) AND (result_plank_details_json IS NULL) AND (result_artifacts_json IS NULL) AND (result_model_family IS NULL) AND (result_model_version IS NULL) AND (result_feature_schema IS NULL) AND (result_predicted_label IS NULL) AND (result_confidence IS NULL) AND (result_pose_quality IS NULL)) OR ((result_feedback_json IS NOT NULL) AND (result_created_at IS NOT NULL) AND (result_result_kind IS NOT NULL) AND (result_result_schema_version IS NOT NULL) AND (result_algorithm_version IS NOT NULL) AND (result_artifacts_json IS NOT NULL))))
);

ALTER TABLE ONLY analysis_jobs
    ADD CONSTRAINT analysis_jobs_pkey PRIMARY KEY (analysis_id);

CREATE INDEX idx_analysis_jobs_reference ON analysis_jobs USING btree (reference_id);

CREATE INDEX idx_analysis_jobs_status_created ON analysis_jobs USING btree (status, created_at);

CREATE INDEX idx_analysis_jobs_upload ON analysis_jobs USING btree (upload_id);

CREATE INDEX idx_analysis_jobs_user_created ON analysis_jobs USING btree (user_id, created_at DESC) WHERE (user_id IS NOT NULL);

CREATE INDEX idx_motionbook_analysis_results_kind_created ON analysis_jobs USING btree (result_result_kind, result_created_at DESC) WHERE (result_feedback_json IS NOT NULL);

ALTER TABLE ONLY analysis_jobs
    ADD CONSTRAINT analysis_jobs_reference_id_fkey FOREIGN KEY (reference_id) REFERENCES reference_videos(reference_id) ON DELETE SET NULL;

ALTER TABLE ONLY analysis_jobs
    ADD CONSTRAINT analysis_jobs_upload_id_fkey FOREIGN KEY (upload_id) REFERENCES user_video_uploads(upload_id);
