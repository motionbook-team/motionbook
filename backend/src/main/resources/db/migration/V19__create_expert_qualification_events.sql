CREATE TABLE expert_qualification_events (
    event_id UUID PRIMARY KEY,
    member_id UUID NOT NULL REFERENCES expert_qualifications(member_id) ON DELETE RESTRICT,
    actor_member_id UUID NOT NULL REFERENCES members(member_id) ON DELETE RESTRICT,
    event_type VARCHAR(24) NOT NULL,
    from_status VARCHAR(16) NOT NULL,
    to_status VARCHAR(16) NOT NULL,
    reason VARCHAR(500) NOT NULL CHECK (reason ~ '[^[:space:]]'),
    change_source VARCHAR(24) NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT expert_qualification_events_transition_check
        CHECK (event_type = 'REVOKED' AND from_status = 'ACTIVE'
            AND to_status = 'REVOKED' AND change_source = 'ADMIN_API')
);

CREATE INDEX idx_expert_qualification_events_member_time
    ON expert_qualification_events (member_id, occurred_at DESC, event_id DESC);

CREATE INDEX idx_expert_qualification_events_actor
    ON expert_qualification_events (actor_member_id);
