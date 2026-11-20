-- Record applications and current qualifications separately. Existing EXPERT roles
-- are not evidence of approval and are deliberately not backfilled by this migration.
CREATE TABLE expert_applications (
    application_id UUID PRIMARY KEY,
    member_id UUID NOT NULL REFERENCES members(member_id) ON DELETE RESTRICT,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_by UUID REFERENCES members(member_id) ON DELETE RESTRICT,
    reviewed_at TIMESTAMPTZ,

    CONSTRAINT expert_applications_review_check CHECK (
        (status = 'PENDING' AND reviewed_by IS NULL AND reviewed_at IS NULL)
        OR (status IN ('APPROVED', 'REJECTED') AND reviewed_by IS NOT NULL
            AND reviewed_at IS NOT NULL AND reviewed_at >= submitted_at)
    ),
    CONSTRAINT expert_applications_member_application_status_key
        UNIQUE (member_id, application_id, status)
);

CREATE UNIQUE INDEX uq_expert_applications_pending_member
    ON expert_applications (member_id)
    WHERE status = 'PENDING';

CREATE INDEX idx_expert_applications_member_submitted
    ON expert_applications (member_id, submitted_at DESC, application_id);

CREATE TABLE expert_qualifications (
    member_id UUID PRIMARY KEY REFERENCES members(member_id) ON DELETE RESTRICT,
    status VARCHAR(16) NOT NULL CHECK (status IN ('ACTIVE', 'REVOKED')),
    source VARCHAR(16) NOT NULL CHECK (source IN ('ADMIN_APPROVAL', 'LEGACY_ROLE')),
    application_id UUID,
    -- A fixed FK component restricts referenced applications to approved applications
    -- for the same member. Legacy qualifications have no application to reference.
    application_status VARCHAR(16) GENERATED ALWAYS AS ('APPROVED') STORED,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT expert_qualifications_source_application_check CHECK (
        (source = 'ADMIN_APPROVAL' AND application_id IS NOT NULL)
        OR (source = 'LEGACY_ROLE' AND application_id IS NULL)
    ),
    CONSTRAINT expert_qualifications_approved_application_fk
        FOREIGN KEY (member_id, application_id, application_status)
        REFERENCES expert_applications (member_id, application_id, status)
        ON DELETE RESTRICT,
    CONSTRAINT expert_qualifications_timestamps_check CHECK (updated_at >= granted_at)
);
