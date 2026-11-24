ALTER TABLE members ADD COLUMN nickname VARCHAR(30);
ALTER TABLE members ADD COLUMN profile_image_key VARCHAR(36);
ALTER TABLE members ADD COLUMN credential_version BIGINT NOT NULL DEFAULT 0;
