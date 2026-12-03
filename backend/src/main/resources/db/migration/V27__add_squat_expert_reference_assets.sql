-- Dedicated squat demo expert; do not rewrite existing accounts or entitlements.
INSERT INTO members(member_id,email,password_hash,role,nickname)
SELECT 'a1000000-0000-4000-8000-000000000007'::uuid,'mock-expert-07@motionbook.test',password_hash,'USER','유현호'
FROM members WHERE email='mock-expert-01@motionbook.test';

INSERT INTO expert_applications(application_id,member_id,status,submitted_at,reviewed_by,reviewed_at)
SELECT 'a2000000-0000-4000-8000-000000000007'::uuid,'a1000000-0000-4000-8000-000000000007'::uuid,'APPROVED',now(),COALESCE(
 (SELECT member_id FROM members WHERE role='ADMIN' ORDER BY created_at,member_id LIMIT 1),
 (SELECT member_id FROM members WHERE email='mock-expert-01@motionbook.test')),now();

INSERT INTO expert_qualifications(member_id,status,source,application_id)
VALUES ('a1000000-0000-4000-8000-000000000007','ACTIVE','ADMIN_APPROVAL','a2000000-0000-4000-8000-000000000007');

INSERT INTO expert_public_profiles(member_id,specialties,experience_summary,bio,published_at)
VALUES ('a1000000-0000-4000-8000-000000000007',ARRAY['스쿼트'],'스쿼트 기준 영상 담당','개발 및 검증용 전문가 계정',now());

CREATE TEMP TABLE squat_seed_assets (reference_id uuid, package_id uuid, title text, duration double precision) ON COMMIT DROP;
INSERT INTO squat_seed_assets VALUES
('0b881423-d965-403e-ac58-f351d2567c2d','a3000000-0000-4000-8000-000000000001','스쿼트 기준 영상 1',6.25),
('2770301b-bd15-4a22-8488-c2f9825a6664','a3000000-0000-4000-8000-000000000002','스쿼트 기준 영상 2',23.32),
('e6ca6db5-bd5b-467e-a759-cfbe77e0d69e','a3000000-0000-4000-8000-000000000003','스쿼트 기준 영상 3',12.309313);

INSERT INTO reference_videos(reference_id,expert_id,exercise_id,title,price_krw,processing_status,hidden,original_file_name,duration_seconds,publication_status,access_mode)
SELECT reference_id,'a1000000-0000-4000-8000-000000000007','SQUAT',title,0,'READY',false,reference_id::text||'.mp4',duration,'PUBLISHED','PACKAGE_ONLY' FROM squat_seed_assets;

INSERT INTO products(product_id,sale_active) SELECT package_id,false FROM squat_seed_assets;
INSERT INTO video_packages(package_id,expert_id,title,description,price_krw,publication_status)
SELECT package_id,'a1000000-0000-4000-8000-000000000007',title||' 패키지','개발 및 검증용 스쿼트 영상',0,'PUBLISHED' FROM squat_seed_assets;
INSERT INTO video_package_items(package_id,reference_id,sort_order) SELECT package_id,reference_id,0 FROM squat_seed_assets;
INSERT INTO product_videos(product_id,reference_id) SELECT package_id,reference_id FROM squat_seed_assets;
