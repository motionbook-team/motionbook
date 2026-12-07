-- Consolidate optional one-to-one expert_public_profiles into its owning members row.

ALTER TABLE members
    ADD COLUMN profile_specialties text[],
    ADD COLUMN profile_experience_summary text,
    ADD COLUMN profile_bio text,
    ADD COLUMN profile_coaching_philosophy text,
    ADD COLUMN profile_credentials jsonb,
    ADD COLUMN profile_published_at timestamptz,
    ADD COLUMN profile_created_at timestamptz,
    ADD COLUMN profile_updated_at timestamptz;
UPDATE members p SET profile_specialties=s.specialties, profile_experience_summary=s.experience_summary, profile_bio=s.bio, profile_coaching_philosophy=s.coaching_philosophy, profile_credentials=s.credentials, profile_published_at=s.published_at, profile_created_at=s.created_at, profile_updated_at=s.updated_at FROM expert_public_profiles s WHERE s.member_id=p.member_id;
ALTER TABLE members ADD CONSTRAINT expert_public_profiles_presence_check CHECK ((profile_specialties IS NULL AND profile_experience_summary IS NULL AND profile_bio IS NULL AND profile_coaching_philosophy IS NULL AND profile_credentials IS NULL AND profile_published_at IS NULL AND profile_created_at IS NULL AND profile_updated_at IS NULL) OR (profile_specialties IS NOT NULL AND profile_experience_summary IS NOT NULL AND profile_bio IS NOT NULL AND profile_coaching_philosophy IS NOT NULL AND profile_credentials IS NOT NULL AND profile_created_at IS NOT NULL AND profile_updated_at IS NOT NULL));
ALTER TABLE members ADD CONSTRAINT expert_public_profiles_merged_check_1 CHECK (profile_created_at IS NULL OR (cardinality(profile_specialties)<=10));
ALTER TABLE members ADD CONSTRAINT expert_public_profiles_merged_check_2 CHECK (profile_created_at IS NULL OR (char_length(profile_experience_summary)<=1000));
ALTER TABLE members ADD CONSTRAINT expert_public_profiles_merged_check_3 CHECK (profile_created_at IS NULL OR (char_length(profile_bio)<=2000));
ALTER TABLE members ADD CONSTRAINT expert_public_profiles_merged_check_4 CHECK (profile_created_at IS NULL OR (char_length(profile_coaching_philosophy)<=2000));
ALTER TABLE members ADD CONSTRAINT expert_public_profiles_merged_check_5 CHECK (profile_created_at IS NULL OR (CASE WHEN jsonb_typeof(profile_credentials)='array' THEN jsonb_array_length(profile_credentials)<=10 ELSE false END));
DO $$
BEGIN
 IF EXISTS (SELECT member_id, specialties, experience_summary, bio, coaching_philosophy, credentials, published_at, created_at, updated_at FROM expert_public_profiles EXCEPT SELECT member_id, profile_specialties, profile_experience_summary, profile_bio, profile_coaching_philosophy, profile_credentials, profile_published_at, profile_created_at, profile_updated_at FROM members WHERE profile_created_at IS NOT NULL)
 OR (SELECT count(*) FROM expert_public_profiles)<>(SELECT count(*) FROM members WHERE profile_created_at IS NOT NULL)
 THEN RAISE EXCEPTION 'expert_public_profiles migration mismatch'; END IF;
END $$;
DROP TABLE expert_public_profiles;
CREATE VIEW expert_public_profiles AS SELECT member_id, profile_specialties AS specialties, profile_experience_summary AS experience_summary, profile_bio AS bio, profile_coaching_philosophy AS coaching_philosophy, profile_credentials AS credentials, profile_published_at AS published_at, profile_created_at AS created_at, profile_updated_at AS updated_at FROM members WHERE profile_created_at IS NOT NULL WITH LOCAL CHECK OPTION;
ALTER VIEW expert_public_profiles ALTER COLUMN specialties SET DEFAULT '{}'::text[];
ALTER VIEW expert_public_profiles ALTER COLUMN experience_summary SET DEFAULT ''::text;
ALTER VIEW expert_public_profiles ALTER COLUMN bio SET DEFAULT ''::text;
ALTER VIEW expert_public_profiles ALTER COLUMN coaching_philosophy SET DEFAULT ''::text;
ALTER VIEW expert_public_profiles ALTER COLUMN credentials SET DEFAULT '[]'::jsonb;
ALTER VIEW expert_public_profiles ALTER COLUMN created_at SET DEFAULT CURRENT_TIMESTAMP;
ALTER VIEW expert_public_profiles ALTER COLUMN updated_at SET DEFAULT CURRENT_TIMESTAMP;
CREATE FUNCTION insert_expert_public_profiles_merged() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE members SET profile_specialties=NEW.specialties, profile_experience_summary=NEW.experience_summary, profile_bio=NEW.bio, profile_coaching_philosophy=NEW.coaching_philosophy, profile_credentials=NEW.credentials, profile_published_at=NEW.published_at, profile_created_at=NEW.created_at, profile_updated_at=NEW.updated_at WHERE member_id=NEW.member_id AND profile_created_at IS NULL;
 IF NOT FOUND THEN
   IF EXISTS(SELECT 1 FROM members WHERE member_id=NEW.member_id) THEN
     RAISE EXCEPTION 'Duplicate expert_public_profiles' USING ERRCODE='23505';
   ELSE RAISE EXCEPTION 'Missing members owner' USING ERRCODE='23503'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER insert_expert_public_profiles_merged INSTEAD OF INSERT ON expert_public_profiles FOR EACH ROW EXECUTE FUNCTION insert_expert_public_profiles_merged();
CREATE FUNCTION delete_expert_public_profiles_merged() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE members SET profile_specialties=NULL, profile_experience_summary=NULL, profile_bio=NULL, profile_coaching_philosophy=NULL, profile_credentials=NULL, profile_published_at=NULL, profile_created_at=NULL, profile_updated_at=NULL WHERE member_id=OLD.member_id AND profile_created_at IS NOT NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER delete_expert_public_profiles_merged INSTEAD OF DELETE ON expert_public_profiles FOR EACH ROW EXECUTE FUNCTION delete_expert_public_profiles_merged();

CREATE FUNCTION restrict_expert_public_profiles_owner_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.profile_created_at IS NOT NULL THEN RAISE EXCEPTION 'expert_public_profiles must be removed first' USING ERRCODE='23503'; END IF; RETURN OLD; END $$;
CREATE TRIGGER restrict_expert_public_profiles_owner_delete BEFORE DELETE ON members FOR EACH ROW EXECUTE FUNCTION restrict_expert_public_profiles_owner_delete();
