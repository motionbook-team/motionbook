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


ALTER TABLE members ADD COLUMN nickname VARCHAR(30);
ALTER TABLE members ADD COLUMN profile_image_key VARCHAR(36);
ALTER TABLE members ADD COLUMN credential_version BIGINT NOT NULL DEFAULT 0;
