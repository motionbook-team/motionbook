-- MotionBook consolidated schema: reference_classification_history

CREATE TABLE reference_classification_history (
    event_id uuid NOT NULL,
    reference_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    old_status character varying(24) NOT NULL,
    new_status character varying(24) NOT NULL,
    old_raw_name character varying(80) NOT NULL,
    new_raw_name character varying(80) NOT NULL,
    old_family_code character varying(16),
    new_family_code character varying(16),
    old_display_name character varying(80),
    new_display_name character varying(80),
    reason character varying(1000),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY reference_classification_history
    ADD CONSTRAINT reference_classification_history_pkey PRIMARY KEY (event_id);

CREATE INDEX idx_reference_classification_history_reference ON reference_classification_history USING btree (reference_id, created_at DESC);

ALTER TABLE ONLY reference_classification_history
    ADD CONSTRAINT reference_classification_history_reference_id_fkey FOREIGN KEY (reference_id) REFERENCES reference_videos(reference_id) ON DELETE CASCADE;
