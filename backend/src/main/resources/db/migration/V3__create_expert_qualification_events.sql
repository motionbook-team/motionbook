-- MotionBook consolidated schema: expert_qualification_events

CREATE TABLE expert_qualification_events (
    event_id uuid NOT NULL,
    member_id uuid NOT NULL,
    actor_member_id uuid NOT NULL,
    event_type character varying(24) NOT NULL,
    from_status character varying(16) NOT NULL,
    to_status character varying(16) NOT NULL,
    reason character varying(500) NOT NULL,
    change_source character varying(24) NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    qualification_present boolean GENERATED ALWAYS AS (true) STORED,
    CONSTRAINT expert_qualification_events_reason_check CHECK (((reason)::text ~ '[^[:space:]]'::text)),
    CONSTRAINT expert_qualification_events_transition_check CHECK ((((event_type)::text = 'REVOKED'::text) AND ((from_status)::text = 'ACTIVE'::text) AND ((to_status)::text = 'REVOKED'::text) AND ((change_source)::text = 'ADMIN_API'::text)))
);

ALTER TABLE ONLY expert_qualification_events
    ADD CONSTRAINT expert_qualification_events_pkey PRIMARY KEY (event_id);

CREATE INDEX idx_expert_qualification_events_actor ON expert_qualification_events USING btree (actor_member_id);

CREATE INDEX idx_expert_qualification_events_member_time ON expert_qualification_events USING btree (member_id, occurred_at DESC, event_id DESC);

ALTER TABLE ONLY expert_qualification_events
    ADD CONSTRAINT expert_qualification_events_actor_member_id_fkey FOREIGN KEY (actor_member_id) REFERENCES members(member_id) ON DELETE RESTRICT;

ALTER TABLE ONLY expert_qualification_events
    ADD CONSTRAINT expert_qualification_events_member_id_fkey FOREIGN KEY (member_id, qualification_present) REFERENCES members(member_id, qualification_present) ON DELETE RESTRICT;
