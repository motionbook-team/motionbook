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
