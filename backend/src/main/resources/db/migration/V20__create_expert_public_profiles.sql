CREATE TABLE expert_public_profiles (
    member_id UUID PRIMARY KEY REFERENCES members(member_id) ON DELETE RESTRICT,
    specialties TEXT[] NOT NULL DEFAULT '{}'
        CHECK (cardinality(specialties) <= 10),
    experience_summary TEXT NOT NULL DEFAULT '' CHECK (char_length(experience_summary) <= 1000),
    bio TEXT NOT NULL DEFAULT '' CHECK (char_length(bio) <= 2000),
    coaching_philosophy TEXT NOT NULL DEFAULT '' CHECK (char_length(coaching_philosophy) <= 2000),
    credentials JSONB NOT NULL DEFAULT '[]'
        CHECK (CASE WHEN jsonb_typeof(credentials) = 'array' THEN jsonb_array_length(credentials) <= 10 ELSE FALSE END),
    published_at TIMESTAMPTZ,
    show_profile_image BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
