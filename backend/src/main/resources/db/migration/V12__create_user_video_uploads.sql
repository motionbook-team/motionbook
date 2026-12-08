-- MotionBook consolidated schema: user_video_uploads

CREATE TABLE user_video_uploads (
    upload_id uuid NOT NULL,
    exercise_id character varying(16),
    original_file_name text NOT NULL,
    duration_seconds double precision NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT user_video_uploads_duration_seconds_check CHECK (((duration_seconds > (0)::double precision) AND (duration_seconds <= (180)::double precision)))
);

ALTER TABLE ONLY user_video_uploads
    ADD CONSTRAINT user_video_uploads_pkey PRIMARY KEY (upload_id);

CREATE INDEX idx_user_video_uploads_exercise ON user_video_uploads USING btree (exercise_id);
