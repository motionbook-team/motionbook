-- MotionBook consolidated schema: reference_exercise_aliases

CREATE TABLE reference_exercise_aliases (
    exercise_id character varying(16) NOT NULL,
    alias character varying(80) NOT NULL
);

ALTER TABLE ONLY reference_exercise_aliases
    ADD CONSTRAINT reference_exercise_aliases_pkey PRIMARY KEY (exercise_id, alias);

ALTER TABLE ONLY reference_exercise_aliases
    ADD CONSTRAINT reference_exercise_aliases_exercise_id_fkey FOREIGN KEY (exercise_id) REFERENCES reference_exercises(exercise_id) ON DELETE CASCADE;
