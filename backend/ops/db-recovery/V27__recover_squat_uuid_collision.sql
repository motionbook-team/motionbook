-- One-time V27 UUID collision recovery. Run only on a verified V26 clone.
-- Do not edit V27__add_squat_expert_reference_assets.sql.
BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM flyway_schema_history WHERE version='26' AND success) THEN
        RAISE EXCEPTION 'Expected successful V26 migration';
    END IF;
    IF EXISTS (SELECT 1 FROM flyway_schema_history WHERE version='27') THEN
        RAISE EXCEPTION 'V27 history already exists; do not run twice';
    END IF;
    IF (SELECT MAX(version::integer) FROM flyway_schema_history WHERE success) <> 26 THEN
        RAISE EXCEPTION 'Expected V26 to be latest successful migration';
    END IF;
    IF (SELECT COUNT(*) FROM members WHERE email='mock-expert-01@motionbook.test') <> 1 THEN
        RAISE EXCEPTION 'Expected exactly one source MOCK expert account';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM reference_videos
        WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d'
          AND exercise_id='SQUAT' AND title='영차!!' AND price_krw=2996
          AND processing_status='READY' AND hidden=FALSE
          AND duration_seconds=6.25 AND publication_status='PUBLISHED'
          AND access_mode='INDIVIDUAL'
          AND expert_id <> 'a1000000-0000-4000-8000-000000000007'::uuid
    ) THEN
        RAISE EXCEPTION 'Existing conflicting video does not match V26 evidence';
    END IF;
    IF (SELECT COUNT(*) FROM product_videos
        WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d'
          AND product_id='44cd9f56-ff97-46fe-970c-0c40e529f278') <> 1 THEN
        RAISE EXCEPTION 'Original single-video product link missing';
    END IF;
    IF (SELECT COUNT(*) FROM purchases WHERE product_id='44cd9f56-ff97-46fe-970c-0c40e529f278') <> 2
       OR (SELECT COUNT(*) FROM purchases WHERE product_id='44cd9f56-ff97-46fe-970c-0c40e529f278' AND status='COMPLETED') <> 1
       OR (SELECT COUNT(*) FROM purchases WHERE product_id='44cd9f56-ff97-46fe-970c-0c40e529f278' AND status='REFUNDED') <> 1 THEN
        RAISE EXCEPTION 'Original completed/refunded purchases do not match evidence';
    END IF;
    IF (SELECT COUNT(*) FROM payment_orders WHERE product_id='44cd9f56-ff97-46fe-970c-0c40e529f278') <> 2 THEN
        RAISE EXCEPTION 'Original payment orders do not match evidence';
    END IF;
    IF (SELECT COUNT(*) FROM analysis_jobs WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d' AND analysis_mode='PRECISION') <> 7 THEN
        RAISE EXCEPTION 'Seven original precision analysis jobs are not present';
    END IF;
    IF (SELECT COUNT(*) FROM motionbook_analysis_results r
        JOIN analysis_jobs j ON j.analysis_id=r.analysis_id
        WHERE j.reference_id='0b881423-d965-403e-ac58-f351d2567c2d') <> 4 THEN
        RAISE EXCEPTION 'Four original analysis results are not present';
    END IF;
    IF (SELECT COUNT(*) FROM reference_classifications
        WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d'
          AND family_code='SQUAT' AND review_status='CLASSIFIED') <> 1 THEN
        RAISE EXCEPTION 'Original reviewed SQUAT classification missing';
    END IF;
    IF (SELECT COUNT(*) FROM reference_motion_embeddings
        WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d') <> 1 THEN
        RAISE EXCEPTION 'Original motion embedding missing';
    END IF;
    IF (SELECT COUNT(*) FROM reference_classification_history
        WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d') <> 1 THEN
        RAISE EXCEPTION 'Original classification history missing';
    END IF;
    IF EXISTS (SELECT 1 FROM members WHERE member_id='a1000000-0000-4000-8000-000000000007'::uuid)
       OR EXISTS (SELECT 1 FROM expert_applications WHERE application_id='a2000000-0000-4000-8000-000000000007'::uuid)
       OR EXISTS (SELECT 1 FROM expert_qualifications WHERE member_id='a1000000-0000-4000-8000-000000000007'::uuid)
       OR EXISTS (SELECT 1 FROM expert_public_profiles WHERE member_id='a1000000-0000-4000-8000-000000000007'::uuid) THEN
        RAISE EXCEPTION 'V27 MOCK expert rows already exist';
    END IF;
    IF EXISTS (SELECT 1 FROM reference_videos
        WHERE reference_id IN ('2770301b-bd15-4a22-8488-c2f9825a6664','e6ca6db5-bd5b-467e-a759-cfbe77e0d69e')) THEN
        RAISE EXCEPTION 'A non-conflicting V27 reference UUID already exists';
    END IF;
    IF EXISTS (SELECT 1 FROM products
        WHERE product_id IN ('a3000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000002','a3000000-0000-4000-8000-000000000003')) THEN
        RAISE EXCEPTION 'A V27 package product UUID already exists';
    END IF;
END
$$;

CREATE TEMP TABLE v27_original_reference_snapshot ON COMMIT DROP AS
SELECT * FROM reference_videos
WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d';

CREATE TEMP TABLE v27_original_relation_snapshot ON COMMIT DROP AS
SELECT
    (SELECT COUNT(*) FROM product_videos WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d') AS product_video_links,
    (SELECT COUNT(*) FROM video_package_items WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d') AS package_items,
    (SELECT COUNT(*) FROM purchases WHERE product_id='44cd9f56-ff97-46fe-970c-0c40e529f278') AS purchases,
    (SELECT COUNT(*) FROM payment_orders WHERE product_id='44cd9f56-ff97-46fe-970c-0c40e529f278') AS payment_orders,
    (SELECT COUNT(*) FROM analysis_jobs WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d') AS analysis_jobs,
    (SELECT COUNT(*) FROM motionbook_analysis_results r JOIN analysis_jobs j ON j.analysis_id=r.analysis_id
     WHERE j.reference_id='0b881423-d965-403e-ac58-f351d2567c2d') AS analysis_results,
    (SELECT COUNT(*) FROM reference_classifications WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d') AS classifications,
    (SELECT COUNT(*) FROM reference_motion_embeddings WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d') AS embeddings,
    (SELECT COUNT(*) FROM reference_classification_history WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d') AS classification_history;

INSERT INTO members(member_id,email,password_hash,role,nickname)
SELECT 'a1000000-0000-4000-8000-000000000007'::uuid,
       'mock-expert-07@motionbook.test',password_hash,'USER','유현호'
FROM members WHERE email='mock-expert-01@motionbook.test';

INSERT INTO expert_applications(application_id,member_id,status,submitted_at,reviewed_by,reviewed_at)
SELECT 'a2000000-0000-4000-8000-000000000007'::uuid,
       'a1000000-0000-4000-8000-000000000007'::uuid,'APPROVED',now(),
       COALESCE(
           (SELECT member_id FROM members WHERE role='ADMIN' ORDER BY created_at,member_id LIMIT 1),
           (SELECT member_id FROM members WHERE email='mock-expert-01@motionbook.test')
       ),now();

INSERT INTO expert_qualifications(member_id,status,source,application_id)
VALUES ('a1000000-0000-4000-8000-000000000007'::uuid,'ACTIVE','ADMIN_APPROVAL',
        'a2000000-0000-4000-8000-000000000007'::uuid);

INSERT INTO expert_public_profiles(member_id,specialties,experience_summary,bio,published_at)
VALUES ('a1000000-0000-4000-8000-000000000007'::uuid,ARRAY['스쿼트'],
        '스쿼트 기준 영상 담당','개발 및 검증용 전문가 계정',now());

CREATE TEMP TABLE v27_seed_assets(
    reference_id uuid, package_id uuid, title text, duration double precision
) ON COMMIT DROP;

-- The conflicting 0b881... slot is intentionally omitted.
INSERT INTO v27_seed_assets(reference_id,package_id,title,duration)
VALUES
('2770301b-bd15-4a22-8488-c2f9825a6664','a3000000-0000-4000-8000-000000000002','스쿼트 기준 영상 2',23.32),
('e6ca6db5-bd5b-467e-a759-cfbe77e0d69e','a3000000-0000-4000-8000-000000000003','스쿼트 기준 영상 3',12.309313);

INSERT INTO reference_videos(reference_id,expert_id,exercise_id,title,price_krw,processing_status,
    hidden,original_file_name,duration_seconds,publication_status,access_mode)
SELECT reference_id,'a1000000-0000-4000-8000-000000000007'::uuid,'SQUAT',title,0,'READY',
       FALSE,reference_id::text||'.mp4',duration,'PUBLISHED','PACKAGE_ONLY'
FROM v27_seed_assets;

INSERT INTO products(product_id,sale_active) SELECT package_id,FALSE FROM v27_seed_assets;

INSERT INTO video_packages(package_id,expert_id,title,description,price_krw,publication_status)
SELECT package_id,'a1000000-0000-4000-8000-000000000007'::uuid,
       title||' 패키지','개발 및 검증용 스쿼트 영상',0,'PUBLISHED'
FROM v27_seed_assets;

INSERT INTO video_package_items(package_id,reference_id,sort_order)
SELECT package_id,reference_id,0 FROM v27_seed_assets;

INSERT INTO product_videos(product_id,reference_id)
SELECT package_id,reference_id FROM v27_seed_assets;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM v27_original_reference_snapshot s
        LEFT JOIN reference_videos r ON r.reference_id = s.reference_id
        WHERE r.reference_id IS NULL
           OR ROW(s.expert_id,s.exercise_id,s.title,s.price_krw,s.processing_status,s.hidden,
                  s.original_file_name,s.duration_seconds,s.publication_status,s.access_mode,s.created_at,s.updated_at)
              IS DISTINCT FROM
              ROW(r.expert_id,r.exercise_id,r.title,r.price_krw,r.processing_status,r.hidden,
                  r.original_file_name,r.duration_seconds,r.publication_status,r.access_mode,r.created_at,r.updated_at)
    ) THEN
        RAISE EXCEPTION 'Original conflicting reference video changed during recovery';
    END IF;

    IF EXISTS (
        SELECT 1 FROM v27_original_relation_snapshot s
        WHERE s.product_video_links <> (SELECT COUNT(*) FROM product_videos WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d')
           OR s.package_items <> (SELECT COUNT(*) FROM video_package_items WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d')
           OR s.purchases <> (SELECT COUNT(*) FROM purchases WHERE product_id='44cd9f56-ff97-46fe-970c-0c40e529f278')
           OR s.payment_orders <> (SELECT COUNT(*) FROM payment_orders WHERE product_id='44cd9f56-ff97-46fe-970c-0c40e529f278')
           OR s.analysis_jobs <> (SELECT COUNT(*) FROM analysis_jobs WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d')
           OR s.analysis_results <> (SELECT COUNT(*) FROM motionbook_analysis_results r JOIN analysis_jobs j ON j.analysis_id=r.analysis_id WHERE j.reference_id='0b881423-d965-403e-ac58-f351d2567c2d')
           OR s.classifications <> (SELECT COUNT(*) FROM reference_classifications WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d')
           OR s.embeddings <> (SELECT COUNT(*) FROM reference_motion_embeddings WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d')
           OR s.classification_history <> (SELECT COUNT(*) FROM reference_classification_history WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d')
    ) THEN
        RAISE EXCEPTION 'A dependent purchase, payment, analysis, classification, or embedding row changed';
    END IF;

    IF (SELECT COUNT(*) FROM reference_videos
        WHERE reference_id IN ('2770301b-bd15-4a22-8488-c2f9825a6664','e6ca6db5-bd5b-467e-a759-cfbe77e0d69e')) <> 2 THEN
        RAISE EXCEPTION 'Both non-conflicting V27 reference videos were not created';
    END IF;
END
$$;

-- Exact original V27 metadata/checksum; the original migration file remains unchanged.
-- skipExecutingMigrations/cherryPick are Flyway Teams features, so this one-off
-- repair records the exact original SQL migration metadata after applying its safe equivalent.
INSERT INTO flyway_schema_history(
    installed_rank,version,description,type,script,checksum,installed_by,installed_on,execution_time,success
)
SELECT COALESCE(MAX(installed_rank),0)+1,'27','add squat expert reference assets','SQL',
       'V27__add_squat_expert_reference_assets.sql',-1248411035,current_user,now(),0,TRUE
FROM flyway_schema_history;

COMMIT;
