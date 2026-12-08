-- MotionBook consolidated schema: reference_exercises

CREATE TABLE reference_exercises (
    exercise_id character varying(16) NOT NULL,
    name character varying(80) NOT NULL,
    description character varying(500) DEFAULT ''::character varying NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE ONLY reference_exercises
    ADD CONSTRAINT reference_exercises_name_key UNIQUE (name);

ALTER TABLE ONLY reference_exercises
    ADD CONSTRAINT reference_exercises_pkey PRIMARY KEY (exercise_id);
