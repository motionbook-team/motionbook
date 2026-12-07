-- Consolidate optional one-to-one reference_classifications into its owning reference_videos row.

ALTER TABLE reference_videos
    ADD COLUMN classification_raw_exercise_name varchar(80),
    ADD COLUMN classification_family_code varchar(16),
    ADD COLUMN classification_display_name varchar(80),
    ADD COLUMN classification_review_status varchar(24),
    ADD COLUMN classification_review_note varchar(1000),
    ADD COLUMN classification_reviewed_by uuid,
    ADD COLUMN classification_reviewed_at timestamptz,
    ADD COLUMN classification_version integer,
    ADD COLUMN classification_created_at timestamptz,
    ADD COLUMN classification_updated_at timestamptz,
    ADD COLUMN classification_ai_status varchar(24),
    ADD COLUMN classification_ai_family_code varchar(16),
    ADD COLUMN classification_ai_new_family_name varchar(80),
    ADD COLUMN classification_ai_exercise_name varchar(80),
    ADD COLUMN classification_ai_equipment varchar(80),
    ADD COLUMN classification_ai_confidence numeric(5,4),
    ADD COLUMN classification_ai_visual_evidence varchar(1000),
    ADD COLUMN classification_ai_movement_summary varchar(1500),
    ADD COLUMN classification_ai_model varchar(80),
    ADD COLUMN classification_ai_error varchar(500),
    ADD COLUMN classification_ai_analyzed_at timestamptz;
UPDATE reference_videos p SET classification_raw_exercise_name=s.raw_exercise_name, classification_family_code=s.family_code, classification_display_name=s.display_name, classification_review_status=s.review_status, classification_review_note=s.review_note, classification_reviewed_by=s.reviewed_by, classification_reviewed_at=s.reviewed_at, classification_version=s.version, classification_created_at=s.created_at, classification_updated_at=s.updated_at, classification_ai_status=s.ai_status, classification_ai_family_code=s.ai_family_code, classification_ai_new_family_name=s.ai_new_family_name, classification_ai_exercise_name=s.ai_exercise_name, classification_ai_equipment=s.ai_equipment, classification_ai_confidence=s.ai_confidence, classification_ai_visual_evidence=s.ai_visual_evidence, classification_ai_movement_summary=s.ai_movement_summary, classification_ai_model=s.ai_model, classification_ai_error=s.ai_error, classification_ai_analyzed_at=s.ai_analyzed_at FROM reference_classifications s WHERE s.reference_id=p.reference_id;
ALTER TABLE reference_videos ADD CONSTRAINT reference_classifications_presence_check CHECK ((classification_raw_exercise_name IS NULL AND classification_family_code IS NULL AND classification_display_name IS NULL AND classification_review_status IS NULL AND classification_review_note IS NULL AND classification_reviewed_by IS NULL AND classification_reviewed_at IS NULL AND classification_version IS NULL AND classification_created_at IS NULL AND classification_updated_at IS NULL AND classification_ai_status IS NULL AND classification_ai_family_code IS NULL AND classification_ai_new_family_name IS NULL AND classification_ai_exercise_name IS NULL AND classification_ai_equipment IS NULL AND classification_ai_confidence IS NULL AND classification_ai_visual_evidence IS NULL AND classification_ai_movement_summary IS NULL AND classification_ai_model IS NULL AND classification_ai_error IS NULL AND classification_ai_analyzed_at IS NULL) OR (classification_raw_exercise_name IS NOT NULL AND classification_review_status IS NOT NULL AND classification_version IS NOT NULL AND classification_created_at IS NOT NULL AND classification_updated_at IS NOT NULL AND classification_ai_status IS NOT NULL));
ALTER TABLE reference_videos ADD CONSTRAINT reference_classifications_merged_check_1 CHECK (classification_raw_exercise_name IS NULL OR (length(trim(classification_raw_exercise_name))>0));
ALTER TABLE reference_videos ADD CONSTRAINT reference_classifications_merged_check_2 CHECK (classification_raw_exercise_name IS NULL OR (classification_review_status IN ('PENDING','CLASSIFIED')));
ALTER TABLE reference_videos ADD CONSTRAINT reference_classifications_merged_check_3 CHECK (classification_raw_exercise_name IS NULL OR (classification_ai_status IN ('NOT_STARTED','PROCESSING','COMPLETED','FAILED')));
ALTER TABLE reference_videos ADD CONSTRAINT reference_classifications_merged_check_4 CHECK (classification_raw_exercise_name IS NULL OR (classification_ai_confidence IS NULL OR classification_ai_confidence BETWEEN 0 AND 1));
DO $$
BEGIN
 IF EXISTS (SELECT reference_id, raw_exercise_name, family_code, display_name, review_status, review_note, reviewed_by, reviewed_at, version, created_at, updated_at, ai_status, ai_family_code, ai_new_family_name, ai_exercise_name, ai_equipment, ai_confidence, ai_visual_evidence, ai_movement_summary, ai_model, ai_error, ai_analyzed_at FROM reference_classifications EXCEPT SELECT reference_id, classification_raw_exercise_name, classification_family_code, classification_display_name, classification_review_status, classification_review_note, classification_reviewed_by, classification_reviewed_at, classification_version, classification_created_at, classification_updated_at, classification_ai_status, classification_ai_family_code, classification_ai_new_family_name, classification_ai_exercise_name, classification_ai_equipment, classification_ai_confidence, classification_ai_visual_evidence, classification_ai_movement_summary, classification_ai_model, classification_ai_error, classification_ai_analyzed_at FROM reference_videos WHERE classification_raw_exercise_name IS NOT NULL)
 OR (SELECT count(*) FROM reference_classifications)<>(SELECT count(*) FROM reference_videos WHERE classification_raw_exercise_name IS NOT NULL)
 THEN RAISE EXCEPTION 'reference_classifications migration mismatch'; END IF;
END $$;
DROP TABLE reference_classifications;
CREATE VIEW reference_classifications AS SELECT reference_id, classification_raw_exercise_name AS raw_exercise_name, classification_family_code AS family_code, classification_display_name AS display_name, classification_review_status AS review_status, classification_review_note AS review_note, classification_reviewed_by AS reviewed_by, classification_reviewed_at AS reviewed_at, classification_version AS version, classification_created_at AS created_at, classification_updated_at AS updated_at, classification_ai_status AS ai_status, classification_ai_family_code AS ai_family_code, classification_ai_new_family_name AS ai_new_family_name, classification_ai_exercise_name AS ai_exercise_name, classification_ai_equipment AS ai_equipment, classification_ai_confidence AS ai_confidence, classification_ai_visual_evidence AS ai_visual_evidence, classification_ai_movement_summary AS ai_movement_summary, classification_ai_model AS ai_model, classification_ai_error AS ai_error, classification_ai_analyzed_at AS ai_analyzed_at FROM reference_videos WHERE classification_raw_exercise_name IS NOT NULL WITH LOCAL CHECK OPTION;
ALTER VIEW reference_classifications ALTER COLUMN review_status SET DEFAULT 'PENDING';
ALTER VIEW reference_classifications ALTER COLUMN version SET DEFAULT 0;
ALTER VIEW reference_classifications ALTER COLUMN created_at SET DEFAULT now();
ALTER VIEW reference_classifications ALTER COLUMN updated_at SET DEFAULT now();
ALTER VIEW reference_classifications ALTER COLUMN ai_status SET DEFAULT 'NOT_STARTED';
CREATE FUNCTION insert_reference_classifications_merged() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE reference_videos SET classification_raw_exercise_name=NEW.raw_exercise_name, classification_family_code=NEW.family_code, classification_display_name=NEW.display_name, classification_review_status=NEW.review_status, classification_review_note=NEW.review_note, classification_reviewed_by=NEW.reviewed_by, classification_reviewed_at=NEW.reviewed_at, classification_version=NEW.version, classification_created_at=NEW.created_at, classification_updated_at=NEW.updated_at, classification_ai_status=NEW.ai_status, classification_ai_family_code=NEW.ai_family_code, classification_ai_new_family_name=NEW.ai_new_family_name, classification_ai_exercise_name=NEW.ai_exercise_name, classification_ai_equipment=NEW.ai_equipment, classification_ai_confidence=NEW.ai_confidence, classification_ai_visual_evidence=NEW.ai_visual_evidence, classification_ai_movement_summary=NEW.ai_movement_summary, classification_ai_model=NEW.ai_model, classification_ai_error=NEW.ai_error, classification_ai_analyzed_at=NEW.ai_analyzed_at WHERE reference_id=NEW.reference_id AND classification_raw_exercise_name IS NULL;
 IF NOT FOUND THEN
   IF EXISTS(SELECT 1 FROM reference_videos WHERE reference_id=NEW.reference_id) THEN
     RAISE EXCEPTION 'Duplicate reference_classifications' USING ERRCODE='23505';
   ELSE RAISE EXCEPTION 'Missing reference_videos owner' USING ERRCODE='23503'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER insert_reference_classifications_merged INSTEAD OF INSERT ON reference_classifications FOR EACH ROW EXECUTE FUNCTION insert_reference_classifications_merged();
CREATE FUNCTION delete_reference_classifications_merged() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE reference_videos SET classification_raw_exercise_name=NULL, classification_family_code=NULL, classification_display_name=NULL, classification_review_status=NULL, classification_review_note=NULL, classification_reviewed_by=NULL, classification_reviewed_at=NULL, classification_version=NULL, classification_created_at=NULL, classification_updated_at=NULL, classification_ai_status=NULL, classification_ai_family_code=NULL, classification_ai_new_family_name=NULL, classification_ai_exercise_name=NULL, classification_ai_equipment=NULL, classification_ai_confidence=NULL, classification_ai_visual_evidence=NULL, classification_ai_movement_summary=NULL, classification_ai_model=NULL, classification_ai_error=NULL, classification_ai_analyzed_at=NULL WHERE reference_id=OLD.reference_id AND classification_raw_exercise_name IS NOT NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER delete_reference_classifications_merged INSTEAD OF DELETE ON reference_classifications FOR EACH ROW EXECUTE FUNCTION delete_reference_classifications_merged();
CREATE INDEX idx_reference_classifications_ai_status ON reference_videos(classification_ai_status,classification_updated_at) WHERE classification_raw_exercise_name IS NOT NULL;
CREATE INDEX idx_reference_classifications_classified ON reference_videos(classification_review_status,classification_family_code,classification_display_name) WHERE classification_raw_exercise_name IS NOT NULL;
CREATE INDEX idx_reference_classifications_status ON reference_videos(classification_review_status,classification_updated_at) WHERE classification_raw_exercise_name IS NOT NULL;
