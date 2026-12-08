-- MotionBook 공통 DB 초기 구조.
-- 회원/전문가 테이블, 결제/분석 결과 테이블은 각 담당자가 추후 V2, V3 ... 파일로 추가합니다.
-- 기존 운동 코드는 PUSHUP/SQUAT/PLANK 문자열로 사용하며 UUID 회원/영상 ID와 구분합니다.

-- 전문가는 기준 영상을 여러 개 등록할 수 있습니다.
-- expert_id는 로그인 모듈의 회원 UUID를 연결할 예정이므로 현재 외래키를 걸지 않습니다.
CREATE TABLE reference_videos (
    reference_id UUID PRIMARY KEY,
    expert_id UUID NOT NULL,
    exercise_id VARCHAR(16) NOT NULL CHECK (exercise_id IN ('PUSHUP', 'SQUAT', 'PLANK')),
    title VARCHAR(120) NOT NULL CHECK (length(trim(title)) > 0),
    price_krw INTEGER NOT NULL DEFAULT 0 CHECK (price_krw >= 0),
    processing_status VARCHAR(20) NOT NULL DEFAULT 'PROCESSING'
        CHECK (processing_status IN ('PROCESSING', 'READY', 'FAILED')),
    hidden BOOLEAN NOT NULL DEFAULT FALSE,
    original_file_name TEXT NOT NULL,
    duration_seconds DOUBLE PRECISION NOT NULL CHECK (duration_seconds > 0 AND duration_seconds <= 180),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_reference_videos_exercise ON reference_videos(exercise_id);
CREATE INDEX idx_reference_videos_expert ON reference_videos(expert_id);

-- 사용자 업로드 영상을 운동 종목별로 보관할 때 필요한 정보만 관리합니다.
-- 영상 파일 자체는 uploads/ 폴더에 저장하며 upload_id를 파일명에 사용합니다.
-- 업로드는 아직 로그인 미연동이므로 user_id를 임의로 채우지 않습니다.
CREATE TABLE user_video_uploads (
    upload_id UUID PRIMARY KEY,
    exercise_id VARCHAR(16) NOT NULL CHECK (exercise_id IN ('PUSHUP', 'SQUAT', 'PLANK')),
    original_file_name TEXT NOT NULL,
    duration_seconds DOUBLE PRECISION NOT NULL CHECK (duration_seconds > 0 AND duration_seconds <= 180),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_user_video_uploads_exercise ON user_video_uploads(exercise_id);


-- Keep the three supported exercise types for legacy catalogue routes, but
-- let new pose-based reference videos exist without a hardcoded exercise code.
ALTER TABLE reference_videos ALTER COLUMN exercise_id DROP NOT NULL;
ALTER TABLE reference_videos ADD COLUMN pose_error TEXT;


-- Generic comparisons can use a reference with no hard-coded exercise category.
-- Keep legacy category values valid, but allow future reference categories.
ALTER TABLE reference_videos DROP CONSTRAINT IF EXISTS reference_videos_exercise_id_check;
ALTER TABLE user_video_uploads DROP CONSTRAINT IF EXISTS user_video_uploads_exercise_id_check;
ALTER TABLE user_video_uploads ALTER COLUMN exercise_id DROP NOT NULL;

-- Reject nonblank dynamically named exercise codes, while allowing NULL.
ALTER TABLE reference_videos ADD CONSTRAINT reference_videos_exercise_id_not_blank
    CHECK (exercise_id IS NULL OR length(trim(exercise_id)) > 0);


-- Exercise catalog and aliases; expert proposals use classification workflow.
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
