-- Preserve every rejected application and link each new review cycle to its predecessor.
ALTER TABLE expert_applications
    ADD COLUMN previous_application_id UUID,
    ADD COLUMN previous_application_status VARCHAR(16)
        GENERATED ALWAYS AS ('REJECTED') STORED,
    ADD COLUMN reopened_by UUID REFERENCES members(member_id) ON DELETE RESTRICT,
    ADD COLUMN reapplication_source VARCHAR(16);

ALTER TABLE expert_applications
    ADD CONSTRAINT expert_applications_previous_rejected_fk
        FOREIGN KEY (member_id, previous_application_id, previous_application_status)
        REFERENCES expert_applications (member_id, application_id, status)
        ON DELETE RESTRICT,
    ADD CONSTRAINT expert_applications_reapplication_source_check
        CHECK (reapplication_source IS NULL OR reapplication_source IN ('MEMBER', 'ADMIN')),
    ADD CONSTRAINT expert_applications_reapplication_metadata_check
        CHECK (
            (previous_application_id IS NULL AND reopened_by IS NULL AND reapplication_source IS NULL)
            OR
            (previous_application_id IS NOT NULL AND reopened_by IS NOT NULL
                AND reapplication_source IS NOT NULL)
        ),
    ADD CONSTRAINT expert_applications_previous_not_self_check
        CHECK (previous_application_id IS NULL OR previous_application_id <> application_id);

COMMENT ON COLUMN expert_applications.previous_application_id IS
    'Rejected application that this new review cycle follows; the original row remains unchanged.';
COMMENT ON COLUMN expert_applications.reopened_by IS
    'Member or administrator who initiated the new review cycle.';
COMMENT ON COLUMN expert_applications.reapplication_source IS
    'MEMBER for applicant resubmission, ADMIN for an administrator-requested re-review.';
