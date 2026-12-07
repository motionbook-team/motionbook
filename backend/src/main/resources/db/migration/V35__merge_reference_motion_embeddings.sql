-- Consolidate optional one-to-one reference_motion_embeddings into its owning reference_videos row.

ALTER TABLE reference_videos
    ADD COLUMN vector_embedding vector(768),
    ADD COLUMN vector_embedding_model varchar(80),
    ADD COLUMN vector_source_kind varchar(12),
    ADD COLUMN vector_embedding_status varchar(16),
    ADD COLUMN vector_error_message varchar(500),
    ADD COLUMN vector_indexed_at timestamptz,
    ADD COLUMN vector_updated_at timestamptz;
UPDATE reference_videos p SET vector_embedding=s.embedding, vector_embedding_model=s.embedding_model, vector_source_kind=s.source_kind, vector_embedding_status=s.embedding_status, vector_error_message=s.error_message, vector_indexed_at=s.indexed_at, vector_updated_at=s.updated_at FROM reference_motion_embeddings s WHERE s.reference_id=p.reference_id;
ALTER TABLE reference_videos ADD CONSTRAINT reference_motion_embeddings_presence_check CHECK ((vector_embedding IS NULL AND vector_embedding_model IS NULL AND vector_source_kind IS NULL AND vector_embedding_status IS NULL AND vector_error_message IS NULL AND vector_indexed_at IS NULL AND vector_updated_at IS NULL) OR (vector_embedding_status IS NOT NULL AND vector_updated_at IS NOT NULL));
ALTER TABLE reference_videos ADD CONSTRAINT reference_motion_embeddings_merged_check_1 CHECK (vector_embedding_status IS NULL OR (vector_embedding_status IN ('NOT_STARTED','PROCESSING','READY','FAILED')));
ALTER TABLE reference_videos ADD CONSTRAINT reference_motion_embeddings_merged_check_2 CHECK (vector_embedding_status IS NULL OR (vector_embedding_status <> 'READY' OR (vector_embedding IS NOT NULL AND vector_embedding_model IS NOT NULL AND vector_source_kind IS NOT NULL)));
DO $$
BEGIN
 IF EXISTS (SELECT reference_id, embedding, embedding_model, source_kind, embedding_status, error_message, indexed_at, updated_at FROM reference_motion_embeddings EXCEPT SELECT reference_id, vector_embedding, vector_embedding_model, vector_source_kind, vector_embedding_status, vector_error_message, vector_indexed_at, vector_updated_at FROM reference_videos WHERE vector_embedding_status IS NOT NULL)
 OR (SELECT count(*) FROM reference_motion_embeddings)<>(SELECT count(*) FROM reference_videos WHERE vector_embedding_status IS NOT NULL)
 THEN RAISE EXCEPTION 'reference_motion_embeddings migration mismatch'; END IF;
END $$;
DROP TABLE reference_motion_embeddings;
CREATE VIEW reference_motion_embeddings AS SELECT reference_id, vector_embedding AS embedding, vector_embedding_model AS embedding_model, vector_source_kind AS source_kind, vector_embedding_status AS embedding_status, vector_error_message AS error_message, vector_indexed_at AS indexed_at, vector_updated_at AS updated_at FROM reference_videos WHERE vector_embedding_status IS NOT NULL WITH LOCAL CHECK OPTION;
ALTER VIEW reference_motion_embeddings ALTER COLUMN embedding_status SET DEFAULT 'NOT_STARTED';
ALTER VIEW reference_motion_embeddings ALTER COLUMN updated_at SET DEFAULT now();
CREATE FUNCTION insert_reference_motion_embeddings_merged() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE reference_videos SET vector_embedding=NEW.embedding, vector_embedding_model=NEW.embedding_model, vector_source_kind=NEW.source_kind, vector_embedding_status=NEW.embedding_status, vector_error_message=NEW.error_message, vector_indexed_at=NEW.indexed_at, vector_updated_at=NEW.updated_at WHERE reference_id=NEW.reference_id AND vector_embedding_status IS NULL;
 IF NOT FOUND THEN
   IF EXISTS(SELECT 1 FROM reference_videos WHERE reference_id=NEW.reference_id) THEN
     RAISE EXCEPTION 'Duplicate reference_motion_embeddings' USING ERRCODE='23505';
   ELSE RAISE EXCEPTION 'Missing reference_videos owner' USING ERRCODE='23503'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER insert_reference_motion_embeddings_merged INSTEAD OF INSERT ON reference_motion_embeddings FOR EACH ROW EXECUTE FUNCTION insert_reference_motion_embeddings_merged();
CREATE FUNCTION delete_reference_motion_embeddings_merged() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE reference_videos SET vector_embedding=NULL, vector_embedding_model=NULL, vector_source_kind=NULL, vector_embedding_status=NULL, vector_error_message=NULL, vector_indexed_at=NULL, vector_updated_at=NULL WHERE reference_id=OLD.reference_id AND vector_embedding_status IS NOT NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER delete_reference_motion_embeddings_merged INSTEAD OF DELETE ON reference_motion_embeddings FOR EACH ROW EXECUTE FUNCTION delete_reference_motion_embeddings_merged();
CREATE INDEX idx_reference_motion_embeddings_cosine ON reference_videos USING hnsw(vector_embedding vector_cosine_ops);
CREATE INDEX idx_reference_motion_embeddings_status ON reference_videos(vector_embedding_status) WHERE vector_embedding_status IS NOT NULL;
