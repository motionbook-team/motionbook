-- A owns member registration and authentication. V5 was coordinated with B.
-- Existing video/feedback/analysis member references are integrated separately
-- with their owners; do not invent accounts for development-only user IDs.
CREATE TABLE members (
    member_id UUID PRIMARY KEY,
    email VARCHAR(254) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'USER'
        CHECK (role IN ('USER', 'EXPERT', 'ADMIN')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
