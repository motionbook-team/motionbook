-- MotionBook consolidated schema: members

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;

CREATE FUNCTION restrict_expert_public_profiles_owner_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN IF OLD.profile_created_at IS NOT NULL THEN RAISE EXCEPTION 'expert_public_profiles must be removed first' USING ERRCODE='23503'; END IF; RETURN OLD; END $$;

CREATE FUNCTION restrict_expert_qualifications_owner_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN IF OLD.qualification_status IS NOT NULL THEN RAISE EXCEPTION 'expert_qualifications must be removed first' USING ERRCODE='23503'; END IF; RETURN OLD; END $$;

CREATE TABLE members (
    member_id uuid NOT NULL,
    email character varying(254) NOT NULL,
    password_hash character varying(255) NOT NULL,
    role character varying(16) DEFAULT 'USER'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    nickname character varying(30),
    profile_image_key character varying(36),
    credential_version bigint DEFAULT 0 NOT NULL,
    profile_specialties text[],
    profile_experience_summary text,
    profile_bio text,
    profile_coaching_philosophy text,
    profile_credentials jsonb,
    profile_published_at timestamp with time zone,
    profile_created_at timestamp with time zone,
    profile_updated_at timestamp with time zone,
    qualification_status character varying(16),
    qualification_source character varying(16),
    qualification_application_id uuid,
    qualification_application_status character varying(16),
    qualification_granted_at timestamp with time zone,
    qualification_updated_at timestamp with time zone,
    qualification_present boolean GENERATED ALWAYS AS ((qualification_status IS NOT NULL)) STORED,
    CONSTRAINT expert_public_profiles_merged_check_1 CHECK (((profile_created_at IS NULL) OR (cardinality(profile_specialties) <= 10))),
    CONSTRAINT expert_public_profiles_merged_check_2 CHECK (((profile_created_at IS NULL) OR (char_length(profile_experience_summary) <= 1000))),
    CONSTRAINT expert_public_profiles_merged_check_3 CHECK (((profile_created_at IS NULL) OR (char_length(profile_bio) <= 2000))),
    CONSTRAINT expert_public_profiles_merged_check_4 CHECK (((profile_created_at IS NULL) OR (char_length(profile_coaching_philosophy) <= 2000))),
    CONSTRAINT expert_public_profiles_merged_check_5 CHECK (((profile_created_at IS NULL) OR
CASE
    WHEN (jsonb_typeof(profile_credentials) = 'array'::text) THEN (jsonb_array_length(profile_credentials) <= 10)
    ELSE false
END)),
    CONSTRAINT expert_public_profiles_presence_check CHECK ((((profile_specialties IS NULL) AND (profile_experience_summary IS NULL) AND (profile_bio IS NULL) AND (profile_coaching_philosophy IS NULL) AND (profile_credentials IS NULL) AND (profile_published_at IS NULL) AND (profile_created_at IS NULL) AND (profile_updated_at IS NULL)) OR ((profile_specialties IS NOT NULL) AND (profile_experience_summary IS NOT NULL) AND (profile_bio IS NOT NULL) AND (profile_coaching_philosophy IS NOT NULL) AND (profile_credentials IS NOT NULL) AND (profile_created_at IS NOT NULL) AND (profile_updated_at IS NOT NULL)))),
    CONSTRAINT expert_qualifications_merged_check_1 CHECK (((qualification_status IS NULL) OR ((qualification_status)::text = ANY (ARRAY[('ACTIVE'::character varying)::text, ('REVOKED'::character varying)::text])))),
    CONSTRAINT expert_qualifications_merged_check_2 CHECK (((qualification_status IS NULL) OR ((qualification_source)::text = ANY (ARRAY[('ADMIN_APPROVAL'::character varying)::text, ('LEGACY_ROLE'::character varying)::text])))),
    CONSTRAINT expert_qualifications_merged_check_3 CHECK (((qualification_status IS NULL) OR ((((qualification_source)::text = 'ADMIN_APPROVAL'::text) AND (qualification_application_id IS NOT NULL)) OR (((qualification_source)::text = 'LEGACY_ROLE'::text) AND (qualification_application_id IS NULL))))),
    CONSTRAINT expert_qualifications_merged_check_4 CHECK (((qualification_status IS NULL) OR ((qualification_application_status)::text = 'APPROVED'::text))),
    CONSTRAINT expert_qualifications_merged_check_5 CHECK (((qualification_status IS NULL) OR (qualification_updated_at >= qualification_granted_at))),
    CONSTRAINT expert_qualifications_presence_check CHECK ((((qualification_status IS NULL) AND (qualification_source IS NULL) AND (qualification_application_id IS NULL) AND (qualification_application_status IS NULL) AND (qualification_granted_at IS NULL) AND (qualification_updated_at IS NULL)) OR ((qualification_status IS NOT NULL) AND (qualification_source IS NOT NULL) AND (qualification_application_status IS NOT NULL) AND (qualification_granted_at IS NOT NULL) AND (qualification_updated_at IS NOT NULL)))),
    CONSTRAINT members_role_check CHECK (((role)::text = ANY (ARRAY[('USER'::character varying)::text, ('EXPERT'::character varying)::text, ('ADMIN'::character varying)::text])))
);

ALTER TABLE ONLY members
    ADD CONSTRAINT members_email_key UNIQUE (email);

ALTER TABLE ONLY members
    ADD CONSTRAINT members_member_id_qualification_present_key UNIQUE (member_id, qualification_present);

ALTER TABLE ONLY members
    ADD CONSTRAINT members_pkey PRIMARY KEY (member_id);

CREATE TRIGGER restrict_expert_public_profiles_owner_delete BEFORE DELETE ON members FOR EACH ROW EXECUTE FUNCTION restrict_expert_public_profiles_owner_delete();

CREATE TRIGGER restrict_expert_qualifications_owner_delete BEFORE DELETE ON members FOR EACH ROW EXECUTE FUNCTION restrict_expert_qualifications_owner_delete();
