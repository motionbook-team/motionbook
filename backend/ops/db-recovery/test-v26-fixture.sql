-- TEST ONLY: destructive fixture for a disposable V26 clone. Never run against shared, staging, or production databases.
-- It deletes and reconstructs evidence-specific rows to exercise the V27 recovery script.

BEGIN;
DELETE FROM analysis_jobs WHERE reference_id='0b881423-d965-403e-ac58-f351d2567c2d';
DELETE FROM product_videos WHERE product_id IN ('a3000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000002','a3000000-0000-4000-8000-000000000003');
DELETE FROM video_package_items WHERE package_id IN ('a3000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000002','a3000000-0000-4000-8000-000000000003');
DELETE FROM video_packages WHERE package_id IN ('a3000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000002','a3000000-0000-4000-8000-000000000003');
DELETE FROM products WHERE product_id IN ('a3000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000002','a3000000-0000-4000-8000-000000000003');
DELETE FROM reference_classification_history WHERE reference_id IN ('0b881423-d965-403e-ac58-f351d2567c2d','2770301b-bd15-4a22-8488-c2f9825a6664','e6ca6db5-bd5b-467e-a759-cfbe77e0d69e');
DELETE FROM reference_videos WHERE reference_id IN ('0b881423-d965-403e-ac58-f351d2567c2d','2770301b-bd15-4a22-8488-c2f9825a6664','e6ca6db5-bd5b-467e-a759-cfbe77e0d69e');
DELETE FROM expert_qualification_events WHERE member_id='a1000000-0000-4000-8000-000000000007';
DELETE FROM expert_public_profiles WHERE member_id='a1000000-0000-4000-8000-000000000007';
DELETE FROM expert_qualifications WHERE member_id='a1000000-0000-4000-8000-000000000007';
DELETE FROM expert_applications WHERE application_id='a2000000-0000-4000-8000-000000000007';
DELETE FROM members WHERE member_id='a1000000-0000-4000-8000-000000000007';
DELETE FROM flyway_schema_history WHERE version='27';

INSERT INTO reference_videos(reference_id,expert_id,exercise_id,title,price_krw,processing_status,hidden,original_file_name,duration_seconds,created_at,publication_status,access_mode)
VALUES('0b881423-d965-403e-ac58-f351d2567c2d','ce79e937-8e84-47bf-9a42-e44c8b40c018','SQUAT','영차!!',2996,'READY',FALSE,'0b881423-d965-403e-ac58-f351d2567c2d.mp4',6.25,'2026-11-27T08:51:18.230294+00:00','PUBLISHED','INDIVIDUAL');
INSERT INTO products(product_id,sale_active,created_at) VALUES('44cd9f56-ff97-46fe-970c-0c40e529f278',TRUE,'2026-11-27T08:54:08.65423+00:00');
INSERT INTO product_videos(product_id,reference_id) VALUES('44cd9f56-ff97-46fe-970c-0c40e529f278','0b881423-d965-403e-ac58-f351d2567c2d');

INSERT INTO purchases(purchase_id,member_id,product_id,amount_krw,status,purchased_at,refunded_at,refund_reason)
VALUES
('432a084f-2615-4157-8981-2c41456ab05b','e107566f-77ce-43c2-8a72-2d807a252441','44cd9f56-ff97-46fe-970c-0c40e529f278',2996,'REFUNDED','2026-11-27T08:55:12.990816+00:00','2026-11-27T08:55:43.928841+00:00','ACCIDENTAL_PURCHASE'),
('83daad41-2371-44b9-9b5d-dac48c3b4e24','e107566f-77ce-43c2-8a72-2d807a252441','44cd9f56-ff97-46fe-970c-0c40e529f278',2996,'COMPLETED','2026-11-27T08:56:49.023691+00:00',NULL,NULL);

INSERT INTO payment_orders(order_id,member_id,product_id,product_type,seller_id,amount_krw,snapshot,item_name,callback_state,status,purchase_id,created_at)
VALUES
('9218bb94-ac5e-472c-8c50-477218be4490','e107566f-77ce-43c2-8a72-2d807a252441','44cd9f56-ff97-46fe-970c-0c40e529f278','SINGLE','ce79e937-8e84-47bf-9a42-e44c8b40c018',2996,'{"productId":"44cd9f56-ff97-46fe-970c-0c40e529f278"}','영차!!','9218bb94-ac5e-472c-8c50-477218be4491','CANCELED','432a084f-2615-4157-8981-2c41456ab05b','2026-11-27T08:54:57.721787+00:00'),
('4e246a5d-2ff7-405b-886f-108bf7df519a','e107566f-77ce-43c2-8a72-2d807a252441','44cd9f56-ff97-46fe-970c-0c40e529f278','SINGLE','ce79e937-8e84-47bf-9a42-e44c8b40c018',2996,'{"productId":"44cd9f56-ff97-46fe-970c-0c40e529f278"}','영차!!','4e246a5d-2ff7-405b-886f-108bf7df519b','COMPLETED','83daad41-2371-44b9-9b5d-dac48c3b4e24','2026-11-27T08:56:38.753098+00:00');

INSERT INTO user_video_uploads(upload_id,exercise_id,original_file_name,duration_seconds)
VALUES
('ca292628-ba2a-477b-ace3-3d88664d59e3','SQUAT','precision-01.mp4',12),
('278f3983-b601-4b75-b544-4b11e4aa4511','SQUAT','precision-02.mp4',12),
('d766af31-506e-4cc5-ac2b-52c933746515','SQUAT','precision-03.mp4',12),
('0c2b2839-33d8-45e5-8123-ceb75774d2cf','SQUAT','precision-04.mp4',12),
('781f2cb5-84fb-4f98-9ab6-30f640fb13d6','SQUAT','precision-05.mp4',12),
('361b15dc-dd1d-484c-8d27-bd131d281c39','SQUAT','precision-06.mp4',12),
('879143e8-0e8a-4e3b-bd14-4ecf0d6bffa7','SQUAT','precision-07.mp4',12);

INSERT INTO analysis_jobs(analysis_id,reference_id,upload_id,user_id,status,analysis_mode,created_at,finished_at,error_code)
VALUES
('3c7029bc-6fde-4ee5-bed5-5c39e0939d7a','0b881423-d965-403e-ac58-f351d2567c2d','ca292628-ba2a-477b-ace3-3d88664d59e3','e107566f-77ce-43c2-8a72-2d807a252441','COMPLETED','PRECISION','2026-11-27T08:57:10.470423+00:00','2026-11-27T08:57:50.750124+00:00',NULL),
('4098d6f4-4c13-46be-9ecb-8f6e9beb6a1d','0b881423-d965-403e-ac58-f351d2567c2d','278f3983-b601-4b75-b544-4b11e4aa4511','e107566f-77ce-43c2-8a72-2d807a252441','COMPLETED','PRECISION','2026-11-27T11:50:11.900436+00:00','2026-11-27T11:50:59.660424+00:00',NULL),
('0acab8e9-af8e-4916-a327-8f050a7733c2','0b881423-d965-403e-ac58-f351d2567c2d','d766af31-506e-4cc5-ac2b-52c933746515','e107566f-77ce-43c2-8a72-2d807a252441','NOT_COMPARABLE','PRECISION','2026-11-30T05:53:17.204413+00:00','2026-11-30T05:54:25.661688+00:00','NOT_COMPARABLE'),
('b0afd72b-1e88-4140-b9cf-4cc71a7e5d49','0b881423-d965-403e-ac58-f351d2567c2d','0c2b2839-33d8-45e5-8123-ceb75774d2cf','e107566f-77ce-43c2-8a72-2d807a252441','NOT_COMPARABLE','PRECISION','2026-11-30T05:58:35.059551+00:00','2026-11-30T05:59:21.335540+00:00','NOT_COMPARABLE'),
('5151b7f9-6b8c-403b-b90f-b00b807a2eaf','0b881423-d965-403e-ac58-f351d2567c2d','781f2cb5-84fb-4f98-9ab6-30f640fb13d6','e107566f-77ce-43c2-8a72-2d807a252441','NOT_COMPARABLE','PRECISION','2026-11-30T05:59:44.626319+00:00','2026-11-30T06:00:55.455150+00:00','NOT_COMPARABLE'),
('fc5e5e68-09f9-42a4-be94-68695abf31ab','0b881423-d965-403e-ac58-f351d2567c2d','361b15dc-dd1d-484c-8d27-bd131d281c39','e107566f-77ce-43c2-8a72-2d807a252441','COMPLETED','PRECISION','2026-11-30T06:04:24.832715+00:00','2026-11-30T06:05:16.725331+00:00',NULL),
('4f542a45-0cb4-4810-a6c0-5ab7e3000e73','0b881423-d965-403e-ac58-f351d2567c2d','879143e8-0e8a-4e3b-bd14-4ecf0d6bffa7','e107566f-77ce-43c2-8a72-2d807a252441','COMPLETED','PRECISION','2026-12-01T01:28:25.070174+00:00','2026-12-01T01:29:14.990110+00:00',NULL);

INSERT INTO motionbook_analysis_results(analysis_id,exercise_id,score,feedback_json,squat_details_json,created_at,result_kind,result_schema_version,algorithm_version)
VALUES
('3c7029bc-6fde-4ee5-bed5-5c39e0939d7a','SQUAT',88.48714065625,'[]','{}','2026-11-27T08:57:50.750124+00:00','SCORED',1,'legacy-scored-v1'),
('4098d6f4-4c13-46be-9ecb-8f6e9beb6a1d','SQUAT',77.96143342857142,'[]','{}','2026-11-27T11:50:59.660424+00:00','SCORED',1,'legacy-scored-v1'),
('fc5e5e68-09f9-42a4-be94-68695abf31ab','SQUAT',90.15125155555555,'[]','{}','2026-11-30T06:05:16.725331+00:00','SCORED',1,'legacy-scored-v1'),
('4f542a45-0cb4-4810-a6c0-5ab7e3000e73','SQUAT',77.13245775,'[]','{}','2026-12-01T01:29:14.990110+00:00','SCORED',1,'legacy-scored-v1');

INSERT INTO reference_classifications(reference_id,raw_exercise_name,family_code,review_status,version,reviewed_by,reviewed_at)
VALUES('0b881423-d965-403e-ac58-f351d2567c2d','영차!!','SQUAT','CLASSIFIED',1,'ce79e937-8e84-47bf-9a42-e44c8b40c018','2026-11-27T08:53:00+00:00');

INSERT INTO reference_motion_embeddings(reference_id)
VALUES('0b881423-d965-403e-ac58-f351d2567c2d');

INSERT INTO reference_classification_history(event_id,reference_id,actor_id,old_status,new_status,old_raw_name,new_raw_name,old_family_code,new_family_code,new_display_name,reason)
VALUES('f7f6d8e0-99c1-4f0c-a5c9-71a4f5b0f001','0b881423-d965-403e-ac58-f351d2567c2d',
       'ce79e937-8e84-47bf-9a42-e44c8b40c018','PENDING','CLASSIFIED','영차!!','영차!!',NULL,'SQUAT','스쿼트','기존 영상 분류');
COMMIT;
