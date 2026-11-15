-- Expert reference taxonomy; legacy upload exercise codes remain unchanged.
CREATE TABLE reference_exercises (
    exercise_id VARCHAR(16) PRIMARY KEY,
    name VARCHAR(80) NOT NULL UNIQUE,
    description VARCHAR(500) NOT NULL DEFAULT '',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE reference_exercise_aliases (
    exercise_id VARCHAR(16) NOT NULL REFERENCES reference_exercises(exercise_id) ON DELETE CASCADE,
    alias VARCHAR(80) NOT NULL,
    PRIMARY KEY (exercise_id, alias)
);
CREATE TABLE reference_exercise_requests (
    request_id UUID PRIMARY KEY,
    expert_id UUID NOT NULL,
    proposed_name VARCHAR(80) NOT NULL CHECK (length(trim(proposed_name)) > 0),
    description VARCHAR(500),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_reference_exercise_requests_status ON reference_exercise_requests(status, created_at DESC);
INSERT INTO reference_exercises(exercise_id, name, description) VALUES
    ('PUSHUP', '푸시업', '상체 및 코어 운동'),
    ('SQUAT', '스쿼트', '하체 운동'),
    ('PLANK', '플랭크', '코어 지구력 운동');
INSERT INTO reference_exercise_aliases(exercise_id, alias) VALUES
    ('PUSHUP','팔굽혀펴기'), ('PUSHUP','푸쉬업'),
    ('SQUAT','스쾃'), ('PLANK','플랭크 자세');
-- Legacy reference rows may contain previously accepted custom exercise IDs.
-- Enforce approved taxonomy for new submissions in the API; migrate legacy rows
-- separately before introducing a foreign key on reference_videos.
