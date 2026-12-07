-- Consolidate optional one-to-one expert_qualifications into its owning members row.
ALTER TABLE expert_qualification_events DROP CONSTRAINT expert_qualification_events_member_id_fkey;
ALTER TABLE members
    ADD COLUMN qualification_status varchar(16),
    ADD COLUMN qualification_source varchar(16),
    ADD COLUMN qualification_application_id uuid,
    ADD COLUMN qualification_application_status varchar(16),
    ADD COLUMN qualification_granted_at timestamptz,
    ADD COLUMN qualification_updated_at timestamptz;
UPDATE members p SET qualification_status=s.status, qualification_source=s.source, qualification_application_id=s.application_id, qualification_application_status=s.application_status, qualification_granted_at=s.granted_at, qualification_updated_at=s.updated_at FROM expert_qualifications s WHERE s.member_id=p.member_id;
ALTER TABLE members ADD CONSTRAINT expert_qualifications_presence_check CHECK ((qualification_status IS NULL AND qualification_source IS NULL AND qualification_application_id IS NULL AND qualification_application_status IS NULL AND qualification_granted_at IS NULL AND qualification_updated_at IS NULL) OR (qualification_status IS NOT NULL AND qualification_source IS NOT NULL AND qualification_application_status IS NOT NULL AND qualification_granted_at IS NOT NULL AND qualification_updated_at IS NOT NULL));
ALTER TABLE members ADD CONSTRAINT expert_qualifications_merged_check_1 CHECK (qualification_status IS NULL OR (qualification_status IN ('ACTIVE','REVOKED')));
ALTER TABLE members ADD CONSTRAINT expert_qualifications_merged_check_2 CHECK (qualification_status IS NULL OR (qualification_source IN ('ADMIN_APPROVAL','LEGACY_ROLE')));
ALTER TABLE members ADD CONSTRAINT expert_qualifications_merged_check_3 CHECK (qualification_status IS NULL OR (((qualification_source='ADMIN_APPROVAL' AND qualification_application_id IS NOT NULL) OR (qualification_source='LEGACY_ROLE' AND qualification_application_id IS NULL))));
ALTER TABLE members ADD CONSTRAINT expert_qualifications_merged_check_4 CHECK (qualification_status IS NULL OR (qualification_application_status='APPROVED'));
ALTER TABLE members ADD CONSTRAINT expert_qualifications_merged_check_5 CHECK (qualification_status IS NULL OR (qualification_updated_at>=qualification_granted_at));
DO $$
BEGIN
 IF EXISTS (SELECT member_id, status, source, application_id, application_status, granted_at, updated_at FROM expert_qualifications EXCEPT SELECT member_id, qualification_status, qualification_source, qualification_application_id, qualification_application_status, qualification_granted_at, qualification_updated_at FROM members WHERE qualification_status IS NOT NULL)
 OR (SELECT count(*) FROM expert_qualifications)<>(SELECT count(*) FROM members WHERE qualification_status IS NOT NULL)
 THEN RAISE EXCEPTION 'expert_qualifications migration mismatch'; END IF;
END $$;
DROP TABLE expert_qualifications;
CREATE VIEW expert_qualifications AS SELECT member_id, qualification_status AS status, qualification_source AS source, qualification_application_id AS application_id, qualification_application_status AS application_status, qualification_granted_at AS granted_at, qualification_updated_at AS updated_at FROM members WHERE qualification_status IS NOT NULL WITH LOCAL CHECK OPTION;
ALTER VIEW expert_qualifications ALTER COLUMN application_status SET DEFAULT 'APPROVED';
ALTER VIEW expert_qualifications ALTER COLUMN granted_at SET DEFAULT CURRENT_TIMESTAMP;
ALTER VIEW expert_qualifications ALTER COLUMN updated_at SET DEFAULT CURRENT_TIMESTAMP;
CREATE FUNCTION insert_expert_qualifications_merged() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE members SET qualification_status=NEW.status, qualification_source=NEW.source, qualification_application_id=NEW.application_id, qualification_application_status=NEW.application_status, qualification_granted_at=NEW.granted_at, qualification_updated_at=NEW.updated_at WHERE member_id=NEW.member_id AND qualification_status IS NULL;
 IF NOT FOUND THEN
   IF EXISTS(SELECT 1 FROM members WHERE member_id=NEW.member_id) THEN
     RAISE EXCEPTION 'Duplicate expert_qualifications' USING ERRCODE='23505';
   ELSE RAISE EXCEPTION 'Missing members owner' USING ERRCODE='23503'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER insert_expert_qualifications_merged INSTEAD OF INSERT ON expert_qualifications FOR EACH ROW EXECUTE FUNCTION insert_expert_qualifications_merged();
CREATE FUNCTION delete_expert_qualifications_merged() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE members SET qualification_status=NULL, qualification_source=NULL, qualification_application_id=NULL, qualification_application_status=NULL, qualification_granted_at=NULL, qualification_updated_at=NULL WHERE member_id=OLD.member_id AND qualification_status IS NOT NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER delete_expert_qualifications_merged INSTEAD OF DELETE ON expert_qualifications FOR EACH ROW EXECUTE FUNCTION delete_expert_qualifications_merged();
ALTER TABLE members ADD CONSTRAINT members_qualification_application_fk FOREIGN KEY(member_id,qualification_application_id,qualification_application_status) REFERENCES expert_applications(member_id,application_id,status) ON DELETE RESTRICT;
ALTER TABLE members ADD COLUMN qualification_present boolean GENERATED ALWAYS AS (qualification_status IS NOT NULL) STORED;
ALTER TABLE members ADD UNIQUE(member_id,qualification_present);
ALTER TABLE expert_qualification_events ADD COLUMN qualification_present boolean GENERATED ALWAYS AS (true) STORED;
ALTER TABLE expert_qualification_events ADD CONSTRAINT expert_qualification_events_member_id_fkey FOREIGN KEY(member_id,qualification_present) REFERENCES members(member_id,qualification_present) ON DELETE RESTRICT;
CREATE FUNCTION restrict_expert_qualifications_owner_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.qualification_status IS NOT NULL THEN RAISE EXCEPTION 'expert_qualifications must be removed first' USING ERRCODE='23503'; END IF; RETURN OLD; END $$;
CREATE TRIGGER restrict_expert_qualifications_owner_delete BEFORE DELETE ON members FOR EACH ROW EXECUTE FUNCTION restrict_expert_qualifications_owner_delete();
