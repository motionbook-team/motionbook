-- Store independent vector representations; review decisions remain the source of truth.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE reference_motion_embeddings (
    reference_id UUID PRIMARY KEY REFERENCES reference_videos(reference_id) ON DELETE CASCADE,
    embedding vector(768),
    embedding_model VARCHAR(80),
    source_kind VARCHAR(12),
    embedding_status VARCHAR(16) NOT NULL DEFAULT 'NOT_STARTED'
        CHECK (embedding_status IN ('NOT_STARTED', 'PROCESSING', 'READY', 'FAILED')),
    error_message VARCHAR(500),
    indexed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((embedding_status = 'READY' AND embedding IS NOT NULL
            AND embedding_model IS NOT NULL AND source_kind IS NOT NULL)
        OR embedding_status <> 'READY')
);

CREATE INDEX idx_reference_motion_embeddings_status
    ON reference_motion_embeddings(embedding_status);
CREATE INDEX idx_reference_motion_embeddings_cosine
    ON reference_motion_embeddings USING hnsw (embedding vector_cosine_ops);
