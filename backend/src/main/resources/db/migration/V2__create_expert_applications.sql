-- MotionBook consolidated schema: expert_applications

CREATE TABLE expert_applications (
    application_id uuid NOT NULL,
    member_id uuid NOT NULL,
    status character varying(16) DEFAULT 'PENDING'::character varying NOT NULL,
    submitted_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    previous_application_id uuid,
    previous_application_status character varying(16) GENERATED ALWAYS AS ('REJECTED'::character varying) STORED,
    reopened_by uuid,
    reapplication_source character varying(16),
    CONSTRAINT expert_applications_previous_not_self_check CHECK (((previous_application_id IS NULL) OR (previous_application_id <> application_id))),
    CONSTRAINT expert_applications_reapplication_metadata_check CHECK ((((previous_application_id IS NULL) AND (reopened_by IS NULL) AND (reapplication_source IS NULL)) OR ((previous_application_id IS NOT NULL) AND (reopened_by IS NOT NULL) AND (reapplication_source IS NOT NULL)))),
    CONSTRAINT expert_applications_reapplication_source_check CHECK (((reapplication_source IS NULL) OR ((reapplication_source)::text = ANY (ARRAY[('MEMBER'::character varying)::text, ('ADMIN'::character varying)::text])))),
    CONSTRAINT expert_applications_review_check CHECK (((((status)::text = 'PENDING'::text) AND (reviewed_by IS NULL) AND (reviewed_at IS NULL)) OR (((status)::text = ANY (ARRAY[('APPROVED'::character varying)::text, ('REJECTED'::character varying)::text])) AND (reviewed_by IS NOT NULL) AND (reviewed_at IS NOT NULL) AND (reviewed_at >= submitted_at)))),
    CONSTRAINT expert_applications_status_check CHECK (((status)::text = ANY (ARRAY[('PENDING'::character varying)::text, ('APPROVED'::character varying)::text, ('REJECTED'::character varying)::text])))
);

ALTER TABLE ONLY expert_applications
    ADD CONSTRAINT expert_applications_member_application_status_key UNIQUE (member_id, application_id, status);

ALTER TABLE ONLY expert_applications
    ADD CONSTRAINT expert_applications_pkey PRIMARY KEY (application_id);

CREATE INDEX idx_expert_applications_member_submitted ON expert_applications USING btree (member_id, submitted_at DESC, application_id);

CREATE UNIQUE INDEX uq_expert_applications_pending_member ON expert_applications USING btree (member_id) WHERE ((status)::text = 'PENDING'::text);

ALTER TABLE ONLY expert_applications
    ADD CONSTRAINT expert_applications_member_id_fkey FOREIGN KEY (member_id) REFERENCES members(member_id) ON DELETE RESTRICT;

ALTER TABLE ONLY expert_applications
    ADD CONSTRAINT expert_applications_previous_rejected_fk FOREIGN KEY (member_id, previous_application_id, previous_application_status) REFERENCES expert_applications(member_id, application_id, status) ON DELETE RESTRICT;

ALTER TABLE ONLY expert_applications
    ADD CONSTRAINT expert_applications_reopened_by_fkey FOREIGN KEY (reopened_by) REFERENCES members(member_id) ON DELETE RESTRICT;

ALTER TABLE ONLY expert_applications
    ADD CONSTRAINT expert_applications_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES members(member_id) ON DELETE RESTRICT;
