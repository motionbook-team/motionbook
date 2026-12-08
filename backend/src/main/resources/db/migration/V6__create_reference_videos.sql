-- MotionBook consolidated schema: reference_videos

CREATE TABLE reference_videos (
    reference_id uuid NOT NULL,
    expert_id uuid NOT NULL,
    exercise_id character varying(16),
    title character varying(120) NOT NULL,
    price_krw integer DEFAULT 0 NOT NULL,
    processing_status character varying(20) DEFAULT 'PROCESSING'::character varying NOT NULL,
    hidden boolean DEFAULT false NOT NULL,
    original_file_name text NOT NULL,
    duration_seconds double precision NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    pose_error text,
    description character varying(2000),
    key_points character varying(1000),
    filming_guide character varying(1000),
    difficulty character varying(40),
    filming_direction character varying(40),
    publication_status character varying(16) DEFAULT 'PUBLISHED'::character varying NOT NULL,
    access_mode character varying(16) DEFAULT 'FREE'::character varying NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    classification_raw_exercise_name character varying(80),
    classification_family_code character varying(16),
    classification_display_name character varying(80),
    classification_review_status character varying(24),
    classification_review_note character varying(1000),
    classification_reviewed_by uuid,
    classification_reviewed_at timestamp with time zone,
    classification_version integer,
    classification_created_at timestamp with time zone,
    classification_updated_at timestamp with time zone,
    classification_ai_status character varying(24),
    classification_ai_family_code character varying(16),
    classification_ai_new_family_name character varying(80),
    classification_ai_exercise_name character varying(80),
    classification_ai_equipment character varying(80),
    classification_ai_confidence numeric(5,4),
    classification_ai_visual_evidence character varying(1000),
    classification_ai_movement_summary character varying(1500),
    classification_ai_model character varying(80),
    classification_ai_error character varying(500),
    classification_ai_analyzed_at timestamp with time zone,
    vector_embedding public.vector(768),
    vector_embedding_model character varying(80),
    vector_source_kind character varying(12),
    vector_embedding_status character varying(16),
    vector_error_message character varying(500),
    vector_indexed_at timestamp with time zone,
    vector_updated_at timestamp with time zone,
    CONSTRAINT reference_classifications_merged_check_1 CHECK (((classification_raw_exercise_name IS NULL) OR (length(TRIM(BOTH FROM classification_raw_exercise_name)) > 0))),
    CONSTRAINT reference_classifications_merged_check_2 CHECK (((classification_raw_exercise_name IS NULL) OR ((classification_review_status)::text = ANY (ARRAY[('PENDING'::character varying)::text, ('CLASSIFIED'::character varying)::text])))),
    CONSTRAINT reference_classifications_merged_check_3 CHECK (((classification_raw_exercise_name IS NULL) OR ((classification_ai_status)::text = ANY (ARRAY[('NOT_STARTED'::character varying)::text, ('PROCESSING'::character varying)::text, ('COMPLETED'::character varying)::text, ('FAILED'::character varying)::text])))),
    CONSTRAINT reference_classifications_merged_check_4 CHECK (((classification_raw_exercise_name IS NULL) OR ((classification_ai_confidence IS NULL) OR ((classification_ai_confidence >= (0)::numeric) AND (classification_ai_confidence <= (1)::numeric))))),
    CONSTRAINT reference_classifications_presence_check CHECK ((((classification_raw_exercise_name IS NULL) AND (classification_family_code IS NULL) AND (classification_display_name IS NULL) AND (classification_review_status IS NULL) AND (classification_review_note IS NULL) AND (classification_reviewed_by IS NULL) AND (classification_reviewed_at IS NULL) AND (classification_version IS NULL) AND (classification_created_at IS NULL) AND (classification_updated_at IS NULL) AND (classification_ai_status IS NULL) AND (classification_ai_family_code IS NULL) AND (classification_ai_new_family_name IS NULL) AND (classification_ai_exercise_name IS NULL) AND (classification_ai_equipment IS NULL) AND (classification_ai_confidence IS NULL) AND (classification_ai_visual_evidence IS NULL) AND (classification_ai_movement_summary IS NULL) AND (classification_ai_model IS NULL) AND (classification_ai_error IS NULL) AND (classification_ai_analyzed_at IS NULL)) OR ((classification_raw_exercise_name IS NOT NULL) AND (classification_review_status IS NOT NULL) AND (classification_version IS NOT NULL) AND (classification_created_at IS NOT NULL) AND (classification_updated_at IS NOT NULL) AND (classification_ai_status IS NOT NULL)))),
    CONSTRAINT reference_motion_embeddings_merged_check_1 CHECK (((vector_embedding_status IS NULL) OR ((vector_embedding_status)::text = ANY (ARRAY[('NOT_STARTED'::character varying)::text, ('PROCESSING'::character varying)::text, ('READY'::character varying)::text, ('FAILED'::character varying)::text])))),
    CONSTRAINT reference_motion_embeddings_merged_check_2 CHECK (((vector_embedding_status IS NULL) OR (((vector_embedding_status)::text <> 'READY'::text) OR ((vector_embedding IS NOT NULL) AND (vector_embedding_model IS NOT NULL) AND (vector_source_kind IS NOT NULL))))),
    CONSTRAINT reference_motion_embeddings_presence_check CHECK ((((vector_embedding IS NULL) AND (vector_embedding_model IS NULL) AND (vector_source_kind IS NULL) AND (vector_embedding_status IS NULL) AND (vector_error_message IS NULL) AND (vector_indexed_at IS NULL) AND (vector_updated_at IS NULL)) OR ((vector_embedding_status IS NOT NULL) AND (vector_updated_at IS NOT NULL)))),
    CONSTRAINT reference_videos_access_mode_check CHECK (((access_mode)::text = ANY (ARRAY[('FREE'::character varying)::text, ('INDIVIDUAL'::character varying)::text, ('PACKAGE_ONLY'::character varying)::text, ('BOTH'::character varying)::text]))),
    CONSTRAINT reference_videos_duration_seconds_check CHECK (((duration_seconds > (0)::double precision) AND (duration_seconds <= (180)::double precision))),
    CONSTRAINT reference_videos_exercise_id_not_blank CHECK (((exercise_id IS NULL) OR (length(TRIM(BOTH FROM exercise_id)) > 0))),
    CONSTRAINT reference_videos_price_krw_check CHECK ((price_krw >= 0)),
    CONSTRAINT reference_videos_processing_status_check CHECK (((processing_status)::text = ANY (ARRAY[('PROCESSING'::character varying)::text, ('READY'::character varying)::text, ('FAILED'::character varying)::text]))),
    CONSTRAINT reference_videos_publication_status_check CHECK (((publication_status)::text = ANY (ARRAY[('DRAFT'::character varying)::text, ('PUBLISHED'::character varying)::text, ('ARCHIVED'::character varying)::text]))),
    CONSTRAINT reference_videos_title_check CHECK ((length(TRIM(BOTH FROM title)) > 0))
);

ALTER TABLE ONLY reference_videos
    ADD CONSTRAINT reference_videos_pkey PRIMARY KEY (reference_id);

CREATE INDEX idx_reference_classifications_ai_status ON reference_videos USING btree (classification_ai_status, classification_updated_at) WHERE (classification_raw_exercise_name IS NOT NULL);

CREATE INDEX idx_reference_classifications_classified ON reference_videos USING btree (classification_review_status, classification_family_code, classification_display_name) WHERE (classification_raw_exercise_name IS NOT NULL);

CREATE INDEX idx_reference_classifications_status ON reference_videos USING btree (classification_review_status, classification_updated_at) WHERE (classification_raw_exercise_name IS NOT NULL);

CREATE INDEX idx_reference_motion_embeddings_cosine ON reference_videos USING hnsw (vector_embedding public.vector_cosine_ops);

CREATE INDEX idx_reference_motion_embeddings_status ON reference_videos USING btree (vector_embedding_status) WHERE (vector_embedding_status IS NOT NULL);

CREATE INDEX idx_reference_videos_exercise ON reference_videos USING btree (exercise_id);

CREATE INDEX idx_reference_videos_expert ON reference_videos USING btree (expert_id);
