-- One typed interaction store; comment identity and review/like uniqueness remain independent.
ALTER SEQUENCE reference_comments_id_seq OWNED BY NONE;
CREATE TABLE reference_feedback (
    feedback_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reference_id uuid NOT NULL REFERENCES reference_videos(reference_id) ON DELETE CASCADE,
    user_id uuid NOT NULL,
    kind varchar(8) NOT NULL CHECK(kind IN ('COMMENT','REVIEW','LIKE')),
    comment_id bigint,
    rating smallint,
    body varchar(1500),
    created_at timestamptz,
    updated_at timestamptz,
    CHECK (
       (kind='COMMENT' AND comment_id IS NOT NULL AND rating IS NULL AND body IS NOT NULL AND length(trim(body))>0 AND length(body)<=1000 AND created_at IS NOT NULL AND updated_at IS NULL)
       OR (kind='REVIEW' AND comment_id IS NULL AND rating IS NOT NULL AND rating BETWEEN 1 AND 5 AND body IS NOT NULL AND created_at IS NULL AND updated_at IS NOT NULL)
       OR (kind='LIKE' AND comment_id IS NULL AND rating IS NULL AND body IS NULL AND created_at IS NULL AND updated_at IS NULL)
    )
);
CREATE UNIQUE INDEX reference_feedback_comment_id ON reference_feedback(comment_id) WHERE kind='COMMENT';
CREATE UNIQUE INDEX reference_feedback_member_kind ON reference_feedback(reference_id,user_id,kind) WHERE kind IN ('REVIEW','LIKE');
CREATE INDEX reference_feedback_lookup ON reference_feedback(reference_id,kind,created_at DESC,updated_at DESC);
INSERT INTO reference_feedback(reference_id,user_id,kind,comment_id,body,created_at)
SELECT reference_id,user_id,'COMMENT',id,body,created_at FROM reference_comments;
INSERT INTO reference_feedback(reference_id,user_id,kind,rating,body,updated_at)
SELECT reference_id,user_id,'REVIEW',rating,body,updated_at FROM reference_reviews;
INSERT INTO reference_feedback(reference_id,user_id,kind)
SELECT reference_id,user_id,'LIKE' FROM reference_likes;
DO $$
BEGIN
 IF EXISTS (SELECT id,reference_id,user_id,body,created_at FROM reference_comments EXCEPT SELECT comment_id,reference_id,user_id,body,created_at FROM reference_feedback WHERE kind='COMMENT')
 OR EXISTS (SELECT reference_id,user_id,rating,body,updated_at FROM reference_reviews EXCEPT SELECT reference_id,user_id,rating,body,updated_at FROM reference_feedback WHERE kind='REVIEW')
 OR EXISTS (SELECT reference_id,user_id FROM reference_likes EXCEPT SELECT reference_id,user_id FROM reference_feedback WHERE kind='LIKE')
 OR (SELECT count(*) FROM reference_feedback) <> ((SELECT count(*) FROM reference_comments)+(SELECT count(*) FROM reference_reviews)+(SELECT count(*) FROM reference_likes))
 THEN RAISE EXCEPTION 'Feedback migration mismatch'; END IF;
END $$;
DROP TABLE reference_comments,reference_reviews,reference_likes;
CREATE VIEW reference_comments AS SELECT comment_id AS id,reference_id,user_id,body::varchar(1000) AS body,created_at FROM reference_feedback WHERE kind='COMMENT';
CREATE VIEW reference_reviews AS SELECT reference_id,user_id,rating,body,updated_at FROM reference_feedback WHERE kind='REVIEW';
CREATE VIEW reference_likes AS SELECT reference_id,user_id FROM reference_feedback WHERE kind='LIKE';
ALTER VIEW reference_comments ALTER COLUMN id SET DEFAULT nextval('reference_comments_id_seq');
ALTER VIEW reference_comments ALTER COLUMN created_at SET DEFAULT now();
ALTER VIEW reference_reviews ALTER COLUMN body SET DEFAULT '';
ALTER VIEW reference_reviews ALTER COLUMN updated_at SET DEFAULT now();
CREATE FUNCTION insert_reference_feedback_compat() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='reference_comments' THEN
   INSERT INTO reference_feedback(reference_id,user_id,kind,comment_id,body,created_at)
   VALUES(NEW.reference_id,NEW.user_id,'COMMENT',NEW.id,NEW.body,NEW.created_at);
 ELSIF TG_TABLE_NAME='reference_reviews' THEN
   INSERT INTO reference_feedback(reference_id,user_id,kind,rating,body,updated_at)
   VALUES(NEW.reference_id,NEW.user_id,'REVIEW',NEW.rating,NEW.body,NEW.updated_at);
 ELSE
   INSERT INTO reference_feedback(reference_id,user_id,kind) VALUES(NEW.reference_id,NEW.user_id,'LIKE');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER reference_comments_insert INSTEAD OF INSERT ON reference_comments FOR EACH ROW EXECUTE FUNCTION insert_reference_feedback_compat();
CREATE TRIGGER reference_reviews_insert INSTEAD OF INSERT ON reference_reviews FOR EACH ROW EXECUTE FUNCTION insert_reference_feedback_compat();
CREATE TRIGGER reference_likes_insert INSTEAD OF INSERT ON reference_likes FOR EACH ROW EXECUTE FUNCTION insert_reference_feedback_compat();
