-- Reproduce the 2026-12-02 local expert demo dataset and its complete content graph.
-- Source: motionbook-backup-20261202-113949.dump (local development snapshot).
-- The snapshot used a different admin UUID. Preserve the admin ownership/reviewer
-- relationship by mapping those references to the destination database ADMIN account.
-- In isolated databases without an ADMIN account, the first seeded demo expert is used.

INSERT INTO public.members (member_id, email, password_hash, role, created_at, nickname, profile_image_key, credential_version)
SELECT r.member_id, r.email, r.password_hash, r.role, r.created_at, r.nickname, r.profile_image_key, r.credential_version
FROM jsonb_populate_record(NULL::public.members, '{"role":"USER","email":"mock-expert-02@motionbook.test","nickname":"\uc774\uc11c\uc5f0","member_id":"a1000000-0000-4000-8000-000000000002","created_at":"2026-12-01T06:17:21.661267+00:00","password_hash":"{pbkdf2}44a5d76fc9377b403e31302d2b58aebf5e2761f4b9b24476ecff8e5362f15b9f7a14525d5502b2856cfcaab783213221","profile_image_key":null,"credential_version":0}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET email=EXCLUDED.email, password_hash=EXCLUDED.password_hash, role=EXCLUDED.role, created_at=EXCLUDED.created_at, nickname=EXCLUDED.nickname, profile_image_key=EXCLUDED.profile_image_key, credential_version=EXCLUDED.credential_version;

INSERT INTO public.members (member_id, email, password_hash, role, created_at, nickname, profile_image_key, credential_version)
SELECT r.member_id, r.email, r.password_hash, r.role, r.created_at, r.nickname, r.profile_image_key, r.credential_version
FROM jsonb_populate_record(NULL::public.members, '{"role":"USER","email":"mock-expert-03@motionbook.test","nickname":"\ubc15\uc900\ud638","member_id":"a1000000-0000-4000-8000-000000000003","created_at":"2026-12-01T06:17:21.661267+00:00","password_hash":"{pbkdf2}44a5d76fc9377b403e31302d2b58aebf5e2761f4b9b24476ecff8e5362f15b9f7a14525d5502b2856cfcaab783213221","profile_image_key":null,"credential_version":0}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET email=EXCLUDED.email, password_hash=EXCLUDED.password_hash, role=EXCLUDED.role, created_at=EXCLUDED.created_at, nickname=EXCLUDED.nickname, profile_image_key=EXCLUDED.profile_image_key, credential_version=EXCLUDED.credential_version;

INSERT INTO public.members (member_id, email, password_hash, role, created_at, nickname, profile_image_key, credential_version)
SELECT r.member_id, r.email, r.password_hash, r.role, r.created_at, r.nickname, r.profile_image_key, r.credential_version
FROM jsonb_populate_record(NULL::public.members, '{"role":"USER","email":"mock-expert-04@motionbook.test","nickname":"\ucd5c\ubbfc\uc9c0","member_id":"a1000000-0000-4000-8000-000000000004","created_at":"2026-12-01T06:17:21.661267+00:00","password_hash":"{pbkdf2}44a5d76fc9377b403e31302d2b58aebf5e2761f4b9b24476ecff8e5362f15b9f7a14525d5502b2856cfcaab783213221","profile_image_key":null,"credential_version":0}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET email=EXCLUDED.email, password_hash=EXCLUDED.password_hash, role=EXCLUDED.role, created_at=EXCLUDED.created_at, nickname=EXCLUDED.nickname, profile_image_key=EXCLUDED.profile_image_key, credential_version=EXCLUDED.credential_version;

INSERT INTO public.members (member_id, email, password_hash, role, created_at, nickname, profile_image_key, credential_version)
SELECT r.member_id, r.email, r.password_hash, r.role, r.created_at, r.nickname, r.profile_image_key, r.credential_version
FROM jsonb_populate_record(NULL::public.members, '{"role":"USER","email":"mock-expert-05@motionbook.test","nickname":"\uc815\uc6b0\uc9c4","member_id":"a1000000-0000-4000-8000-000000000005","created_at":"2026-12-01T06:17:21.661267+00:00","password_hash":"{pbkdf2}44a5d76fc9377b403e31302d2b58aebf5e2761f4b9b24476ecff8e5362f15b9f7a14525d5502b2856cfcaab783213221","profile_image_key":null,"credential_version":0}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET email=EXCLUDED.email, password_hash=EXCLUDED.password_hash, role=EXCLUDED.role, created_at=EXCLUDED.created_at, nickname=EXCLUDED.nickname, profile_image_key=EXCLUDED.profile_image_key, credential_version=EXCLUDED.credential_version;

INSERT INTO public.members (member_id, email, password_hash, role, created_at, nickname, profile_image_key, credential_version)
SELECT r.member_id, r.email, r.password_hash, r.role, r.created_at, r.nickname, r.profile_image_key, r.credential_version
FROM jsonb_populate_record(NULL::public.members, '{"role":"USER","email":"mock-expert-06@motionbook.test","nickname":"\ud55c\uc720\ub098","member_id":"a1000000-0000-4000-8000-000000000006","created_at":"2026-12-01T06:17:21.661267+00:00","password_hash":"{pbkdf2}44a5d76fc9377b403e31302d2b58aebf5e2761f4b9b24476ecff8e5362f15b9f7a14525d5502b2856cfcaab783213221","profile_image_key":null,"credential_version":0}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET email=EXCLUDED.email, password_hash=EXCLUDED.password_hash, role=EXCLUDED.role, created_at=EXCLUDED.created_at, nickname=EXCLUDED.nickname, profile_image_key=EXCLUDED.profile_image_key, credential_version=EXCLUDED.credential_version;

INSERT INTO public.members (member_id, email, password_hash, role, created_at, nickname, profile_image_key, credential_version)
SELECT r.member_id, r.email, r.password_hash, r.role, r.created_at, r.nickname, r.profile_image_key, r.credential_version
FROM jsonb_populate_record(NULL::public.members, '{"role":"USER","email":"mock-expert-01@motionbook.test","nickname":"\uae40\ub3c4\uc724","member_id":"e107566f-77ce-43c2-8a72-2d807a252441","created_at":"2026-12-01T05:59:32.820589+00:00","password_hash":"{pbkdf2}44a5d76fc9377b403e31302d2b58aebf5e2761f4b9b24476ecff8e5362f15b9f7a14525d5502b2856cfcaab783213221","profile_image_key":null,"credential_version":0}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET email=EXCLUDED.email, password_hash=EXCLUDED.password_hash, role=EXCLUDED.role, created_at=EXCLUDED.created_at, nickname=EXCLUDED.nickname, profile_image_key=EXCLUDED.profile_image_key, credential_version=EXCLUDED.credential_version;

CREATE TEMP TABLE _motionbook_mock_seed_context ON COMMIT DROP AS
SELECT COALESCE(
    (SELECT member_id FROM public.members WHERE role = 'ADMIN' ORDER BY created_at, member_id LIMIT 1),
    'e107566f-77ce-43c2-8a72-2d807a252441'::uuid
) AS content_owner_id;

INSERT INTO public.expert_applications (application_id, member_id, status, submitted_at, reviewed_by, reviewed_at)
SELECT r.application_id, r.member_id, r.status, r.submitted_at, ctx.content_owner_id, r.reviewed_at
FROM jsonb_populate_record(NULL::public.expert_applications, '{"status":"APPROVED","member_id":"a1000000-0000-4000-8000-000000000002","reviewed_at":"2026-12-01T06:17:21.689468+00:00","submitted_at":"2026-12-01T06:17:20.689468+00:00","application_id":"a2000000-0000-4000-8000-000000000002"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (application_id) DO UPDATE SET member_id=EXCLUDED.member_id, status=EXCLUDED.status, submitted_at=EXCLUDED.submitted_at, reviewed_by=EXCLUDED.reviewed_by, reviewed_at=EXCLUDED.reviewed_at;

INSERT INTO public.expert_applications (application_id, member_id, status, submitted_at, reviewed_by, reviewed_at)
SELECT r.application_id, r.member_id, r.status, r.submitted_at, ctx.content_owner_id, r.reviewed_at
FROM jsonb_populate_record(NULL::public.expert_applications, '{"status":"APPROVED","member_id":"a1000000-0000-4000-8000-000000000003","reviewed_at":"2026-12-01T06:17:21.689474+00:00","submitted_at":"2026-12-01T06:17:20.689474+00:00","application_id":"a2000000-0000-4000-8000-000000000003"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (application_id) DO UPDATE SET member_id=EXCLUDED.member_id, status=EXCLUDED.status, submitted_at=EXCLUDED.submitted_at, reviewed_by=EXCLUDED.reviewed_by, reviewed_at=EXCLUDED.reviewed_at;

INSERT INTO public.expert_applications (application_id, member_id, status, submitted_at, reviewed_by, reviewed_at)
SELECT r.application_id, r.member_id, r.status, r.submitted_at, ctx.content_owner_id, r.reviewed_at
FROM jsonb_populate_record(NULL::public.expert_applications, '{"status":"APPROVED","member_id":"a1000000-0000-4000-8000-000000000004","reviewed_at":"2026-12-01T06:17:21.689478+00:00","submitted_at":"2026-12-01T06:17:20.689478+00:00","application_id":"a2000000-0000-4000-8000-000000000004"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (application_id) DO UPDATE SET member_id=EXCLUDED.member_id, status=EXCLUDED.status, submitted_at=EXCLUDED.submitted_at, reviewed_by=EXCLUDED.reviewed_by, reviewed_at=EXCLUDED.reviewed_at;

INSERT INTO public.expert_applications (application_id, member_id, status, submitted_at, reviewed_by, reviewed_at)
SELECT r.application_id, r.member_id, r.status, r.submitted_at, ctx.content_owner_id, r.reviewed_at
FROM jsonb_populate_record(NULL::public.expert_applications, '{"status":"APPROVED","member_id":"a1000000-0000-4000-8000-000000000005","reviewed_at":"2026-12-01T06:17:21.689482+00:00","submitted_at":"2026-12-01T06:17:20.689482+00:00","application_id":"a2000000-0000-4000-8000-000000000005"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (application_id) DO UPDATE SET member_id=EXCLUDED.member_id, status=EXCLUDED.status, submitted_at=EXCLUDED.submitted_at, reviewed_by=EXCLUDED.reviewed_by, reviewed_at=EXCLUDED.reviewed_at;

INSERT INTO public.expert_applications (application_id, member_id, status, submitted_at, reviewed_by, reviewed_at)
SELECT r.application_id, r.member_id, r.status, r.submitted_at, ctx.content_owner_id, r.reviewed_at
FROM jsonb_populate_record(NULL::public.expert_applications, '{"status":"APPROVED","member_id":"a1000000-0000-4000-8000-000000000006","reviewed_at":"2026-12-01T06:17:21.689485+00:00","submitted_at":"2026-12-01T06:17:20.689485+00:00","application_id":"a2000000-0000-4000-8000-000000000006"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (application_id) DO UPDATE SET member_id=EXCLUDED.member_id, status=EXCLUDED.status, submitted_at=EXCLUDED.submitted_at, reviewed_by=EXCLUDED.reviewed_by, reviewed_at=EXCLUDED.reviewed_at;

INSERT INTO public.expert_applications (application_id, member_id, status, submitted_at, reviewed_by, reviewed_at)
SELECT r.application_id, r.member_id, r.status, r.submitted_at, ctx.content_owner_id, r.reviewed_at
FROM jsonb_populate_record(NULL::public.expert_applications, '{"status":"APPROVED","member_id":"e107566f-77ce-43c2-8a72-2d807a252441","reviewed_at":"2026-12-01T06:17:21.68937+00:00","submitted_at":"2026-12-01T06:17:20.68937+00:00","application_id":"a2000000-0000-4000-8000-000000000001"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (application_id) DO UPDATE SET member_id=EXCLUDED.member_id, status=EXCLUDED.status, submitted_at=EXCLUDED.submitted_at, reviewed_by=EXCLUDED.reviewed_by, reviewed_at=EXCLUDED.reviewed_at;

INSERT INTO public.expert_qualifications (member_id, status, source, application_id, granted_at, updated_at)
SELECT r.member_id, r.status, r.source, r.application_id, r.granted_at, r.updated_at
FROM jsonb_populate_record(NULL::public.expert_qualifications, '{"source":"ADMIN_APPROVAL","status":"ACTIVE","member_id":"a1000000-0000-4000-8000-000000000002","granted_at":"2026-12-01T06:17:21.689468+00:00","updated_at":"2026-12-01T06:17:21.689468+00:00","application_id":"a2000000-0000-4000-8000-000000000002"}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET status=EXCLUDED.status, source=EXCLUDED.source, application_id=EXCLUDED.application_id, granted_at=EXCLUDED.granted_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.expert_qualifications (member_id, status, source, application_id, granted_at, updated_at)
SELECT r.member_id, r.status, r.source, r.application_id, r.granted_at, r.updated_at
FROM jsonb_populate_record(NULL::public.expert_qualifications, '{"source":"ADMIN_APPROVAL","status":"ACTIVE","member_id":"a1000000-0000-4000-8000-000000000003","granted_at":"2026-12-01T06:17:21.689474+00:00","updated_at":"2026-12-01T06:17:21.689474+00:00","application_id":"a2000000-0000-4000-8000-000000000003"}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET status=EXCLUDED.status, source=EXCLUDED.source, application_id=EXCLUDED.application_id, granted_at=EXCLUDED.granted_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.expert_qualifications (member_id, status, source, application_id, granted_at, updated_at)
SELECT r.member_id, r.status, r.source, r.application_id, r.granted_at, r.updated_at
FROM jsonb_populate_record(NULL::public.expert_qualifications, '{"source":"ADMIN_APPROVAL","status":"ACTIVE","member_id":"a1000000-0000-4000-8000-000000000004","granted_at":"2026-12-01T06:17:21.689478+00:00","updated_at":"2026-12-01T06:17:21.689478+00:00","application_id":"a2000000-0000-4000-8000-000000000004"}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET status=EXCLUDED.status, source=EXCLUDED.source, application_id=EXCLUDED.application_id, granted_at=EXCLUDED.granted_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.expert_qualifications (member_id, status, source, application_id, granted_at, updated_at)
SELECT r.member_id, r.status, r.source, r.application_id, r.granted_at, r.updated_at
FROM jsonb_populate_record(NULL::public.expert_qualifications, '{"source":"ADMIN_APPROVAL","status":"ACTIVE","member_id":"a1000000-0000-4000-8000-000000000005","granted_at":"2026-12-01T06:17:21.689482+00:00","updated_at":"2026-12-01T06:17:21.689482+00:00","application_id":"a2000000-0000-4000-8000-000000000005"}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET status=EXCLUDED.status, source=EXCLUDED.source, application_id=EXCLUDED.application_id, granted_at=EXCLUDED.granted_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.expert_qualifications (member_id, status, source, application_id, granted_at, updated_at)
SELECT r.member_id, r.status, r.source, r.application_id, r.granted_at, r.updated_at
FROM jsonb_populate_record(NULL::public.expert_qualifications, '{"source":"ADMIN_APPROVAL","status":"ACTIVE","member_id":"a1000000-0000-4000-8000-000000000006","granted_at":"2026-12-01T06:17:21.689485+00:00","updated_at":"2026-12-01T06:17:21.689485+00:00","application_id":"a2000000-0000-4000-8000-000000000006"}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET status=EXCLUDED.status, source=EXCLUDED.source, application_id=EXCLUDED.application_id, granted_at=EXCLUDED.granted_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.expert_qualifications (member_id, status, source, application_id, granted_at, updated_at)
SELECT r.member_id, r.status, r.source, r.application_id, r.granted_at, r.updated_at
FROM jsonb_populate_record(NULL::public.expert_qualifications, '{"source":"ADMIN_APPROVAL","status":"ACTIVE","member_id":"e107566f-77ce-43c2-8a72-2d807a252441","granted_at":"2026-12-01T06:17:21.68937+00:00","updated_at":"2026-12-01T06:17:21.68937+00:00","application_id":"a2000000-0000-4000-8000-000000000001"}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET status=EXCLUDED.status, source=EXCLUDED.source, application_id=EXCLUDED.application_id, granted_at=EXCLUDED.granted_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.expert_public_profiles (member_id, specialties, experience_summary, bio, coaching_philosophy, credentials, published_at, show_profile_image, created_at, updated_at)
SELECT r.member_id, r.specialties, r.experience_summary, r.bio, r.coaching_philosophy, r.credentials, r.published_at, r.show_profile_image, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.expert_public_profiles, '{"bio":"\ud638\ud761\uacfc \uc815\ub82c\uc744 \ubc14\ud0d5\uc73c\ub85c \ubab8\uc758 \uc911\uc2ec\uc744 \uc0ac\uc6a9\ud558\ub294 \ubc29\ubc95\uc744 \uc548\ub0b4\ud569\ub2c8\ub2e4.","member_id":"a1000000-0000-4000-8000-000000000002","created_at":"2026-12-01T06:17:21.713555+00:00","updated_at":"2026-12-01T06:17:21.713555+00:00","credentials":[],"specialties":["\ud544\ub77c\ud14c\uc2a4","\ucf54\uc5b4 \ucee8\ub514\uc154\ub2dd"],"published_at":"2026-12-01T06:17:21.713555+00:00","experience_summary":"\ub370\ubaa8 \uacbd\ub825: \ub9e4\ud2b8 \ud544\ub77c\ud14c\uc2a4 \ubc0f \ucf54\uc5b4 \ucee8\ub514\uc154\ub2dd \uc9c0\ub3c4","show_profile_image":false,"coaching_philosophy":"\uc791\uc740 \uc6c0\uc9c1\uc784\ub3c4 \uc815\ud655\ud558\uac8c \uc778\uc9c0\ud558\uace0 \ubc18\ubcf5\ud558\ub294 \uacfc\uc815\uc774 \uc911\uc694\ud569\ub2c8\ub2e4."}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET specialties=EXCLUDED.specialties, experience_summary=EXCLUDED.experience_summary, bio=EXCLUDED.bio, coaching_philosophy=EXCLUDED.coaching_philosophy, credentials=EXCLUDED.credentials, published_at=EXCLUDED.published_at, show_profile_image=EXCLUDED.show_profile_image, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.expert_public_profiles (member_id, specialties, experience_summary, bio, coaching_philosophy, credentials, published_at, show_profile_image, created_at, updated_at)
SELECT r.member_id, r.specialties, r.experience_summary, r.bio, r.coaching_philosophy, r.credentials, r.published_at, r.show_profile_image, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.expert_public_profiles, '{"bio":"\ub2ec\ub9ac\uae30\uc758 \ub9ac\ub4ec\uacfc \ucc29\uc9c0 \ud328\ud134\uc744 \uad00\ucc30\ud574 \ud6a8\uc728\uc801\uc778 \uc6c0\uc9c1\uc784\uc744 \uc5f0\uc2b5\ud569\ub2c8\ub2e4.","member_id":"a1000000-0000-4000-8000-000000000003","created_at":"2026-12-01T06:17:21.713572+00:00","updated_at":"2026-12-01T06:17:21.713572+00:00","credentials":[],"specialties":["\ub7ec\ub2dd","\ub7ec\ub2dd \ud3fc"],"published_at":"2026-12-01T06:17:21.713572+00:00","experience_summary":"\ub370\ubaa8 \uacbd\ub825: \ub7ec\ub2dd \uc790\uc138 \ubc0f \uae30\ucd08 \uccb4\ub825 \ud6c8\ub828 \uc9c0\ub3c4","show_profile_image":false,"coaching_philosophy":"\uae30\ub85d\uc744 \ub192\uc774\uae30 \uc804\uc5d0 \ub0b4 \ubab8\uc5d0 \ub9de\ub294 \ud398\uc774\uc2a4\uc640 \ub9ac\ub4ec\uc744 \ucc3e\uc2b5\ub2c8\ub2e4."}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET specialties=EXCLUDED.specialties, experience_summary=EXCLUDED.experience_summary, bio=EXCLUDED.bio, coaching_philosophy=EXCLUDED.coaching_philosophy, credentials=EXCLUDED.credentials, published_at=EXCLUDED.published_at, show_profile_image=EXCLUDED.show_profile_image, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.expert_public_profiles (member_id, specialties, experience_summary, bio, coaching_philosophy, credentials, published_at, show_profile_image, created_at, updated_at)
SELECT r.member_id, r.specialties, r.experience_summary, r.bio, r.coaching_philosophy, r.credentials, r.published_at, r.show_profile_image, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.expert_public_profiles, '{"bio":"\uad00\uc808 \uac00\ub3d9 \ubc94\uc704\uc640 \uade0\ud615 \uac10\uac01\uc744 \ucc9c\ucc9c\ud788 \ud655\uc7a5\ud558\ub294 \uc218\ub828\uc744 \uc9c4\ud589\ud569\ub2c8\ub2e4.","member_id":"a1000000-0000-4000-8000-000000000004","created_at":"2026-12-01T06:17:21.713575+00:00","updated_at":"2026-12-01T06:17:21.713575+00:00","credentials":[],"specialties":["\uc694\uac00","\ubaa8\ube4c\ub9ac\ud2f0"],"published_at":"2026-12-01T06:17:21.713575+00:00","experience_summary":"\ub370\ubaa8 \uacbd\ub825: \uc694\uac00 \ubc0f \uc804\uc2e0 \ubaa8\ube4c\ub9ac\ud2f0 \uc9c0\ub3c4","show_profile_image":false,"coaching_philosophy":"\uc720\uc5f0\uc131\uc740 \ubb34\ub9ac\ud574\uc11c \ub9cc\ub4dc\ub294 \uac83\uc774 \uc544\ub2c8\ub77c \ud638\ud761\uacfc \uc870\uc808\ub85c \ub113\ud600\uac11\ub2c8\ub2e4."}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET specialties=EXCLUDED.specialties, experience_summary=EXCLUDED.experience_summary, bio=EXCLUDED.bio, coaching_philosophy=EXCLUDED.coaching_philosophy, credentials=EXCLUDED.credentials, published_at=EXCLUDED.published_at, show_profile_image=EXCLUDED.show_profile_image, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.expert_public_profiles (member_id, specialties, experience_summary, bio, coaching_philosophy, credentials, published_at, show_profile_image, created_at, updated_at)
SELECT r.member_id, r.specialties, r.experience_summary, r.bio, r.coaching_philosophy, r.credentials, r.published_at, r.show_profile_image, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.expert_public_profiles, '{"bio":"\uc804\uc2e0 \ud611\uc751\uacfc \ud798 \uc804\ub2ec\uc5d0 \uc9d1\uc911\ud55c \ubc14\ubca8 \ud2b8\ub808\uc774\ub2dd\uc744 \ub2e4\ub8f9\ub2c8\ub2e4.","member_id":"a1000000-0000-4000-8000-000000000005","created_at":"2026-12-01T06:17:21.713578+00:00","updated_at":"2026-12-01T06:17:21.713578+00:00","credentials":[],"specialties":["\uc2a4\ud2b8\ub81d\uc2a4","\ub370\ub4dc\ub9ac\ud504\ud2b8","\ubc14\ubca8 \ud2b8\ub808\uc774\ub2dd"],"published_at":"2026-12-01T06:17:21.713577+00:00","experience_summary":"\ub370\ubaa8 \uacbd\ub825: \uc2a4\ud2b8\ub81d\uc2a4 \ubc0f \ubc14\ubca8 \uae30\ubcf8\uae30 \uc9c0\ub3c4","show_profile_image":false,"coaching_philosophy":"\ubc18\ubcf5 \ud69f\uc218\ubcf4\ub2e4 \ub9e4 \ubc18\ubcf5\uc758 \uc790\uc138\uc640 \ud798\uc758 \uc804\ub2ec\uc744 \ud655\uc778\ud569\ub2c8\ub2e4."}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET specialties=EXCLUDED.specialties, experience_summary=EXCLUDED.experience_summary, bio=EXCLUDED.bio, coaching_philosophy=EXCLUDED.coaching_philosophy, credentials=EXCLUDED.credentials, published_at=EXCLUDED.published_at, show_profile_image=EXCLUDED.show_profile_image, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.expert_public_profiles (member_id, specialties, experience_summary, bio, coaching_philosophy, credentials, published_at, show_profile_image, created_at, updated_at)
SELECT r.member_id, r.specialties, r.experience_summary, r.bio, r.coaching_philosophy, r.credentials, r.published_at, r.show_profile_image, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.expert_public_profiles, '{"bio":"\ub9ac\ub4ec\uc5d0 \ub9de\ucdb0 \uccb4\uc911 \uc774\ub3d9\uacfc \uc0c1\uccb4\u00b7\ud558\uccb4\uc758 \uc5f0\uacb0\uc744 \uc5f0\uc2b5\ud569\ub2c8\ub2e4.","member_id":"a1000000-0000-4000-8000-000000000006","created_at":"2026-12-01T06:17:21.71358+00:00","updated_at":"2026-12-01T06:17:21.71358+00:00","credentials":[],"specialties":["\ub304\uc2a4","\ubc14\ub514 \ucee8\ud2b8\ub864"],"published_at":"2026-12-01T06:17:21.71358+00:00","experience_summary":"\ub370\ubaa8 \uacbd\ub825: \uae30\ucd08 \ub304\uc2a4 \ubc0f \ubc14\ub514 \ucee8\ud2b8\ub864 \uc9c0\ub3c4","show_profile_image":false,"coaching_philosophy":"\ub3d9\uc791\uc744 \ud06c\uac8c \ub9cc\ub4dc\ub294 \uac83\ubcf4\ub2e4 \ud750\ub984\uc744 \uc790\uc5f0\uc2a4\ub7fd\uac8c \uc5f0\uacb0\ud558\ub294 \ub370 \uc9d1\uc911\ud569\ub2c8\ub2e4."}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET specialties=EXCLUDED.specialties, experience_summary=EXCLUDED.experience_summary, bio=EXCLUDED.bio, coaching_philosophy=EXCLUDED.coaching_philosophy, credentials=EXCLUDED.credentials, published_at=EXCLUDED.published_at, show_profile_image=EXCLUDED.show_profile_image, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.expert_public_profiles (member_id, specialties, experience_summary, bio, coaching_philosophy, credentials, published_at, show_profile_image, created_at, updated_at)
SELECT r.member_id, r.specialties, r.experience_summary, r.bio, r.coaching_philosophy, r.credentials, r.published_at, r.show_profile_image, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.expert_public_profiles, '{"bio":"\uae30\ubcf8 \ub3d9\uc791\ubd80\ud130 \uc548\uc815\uc801\uc73c\ub85c \uc313\uc544\uac00\ub294 \uadfc\ub825 \ud2b8\ub808\uc774\ub2dd\uc744 \uc18c\uac1c\ud569\ub2c8\ub2e4.","member_id":"e107566f-77ce-43c2-8a72-2d807a252441","created_at":"2026-12-01T06:17:21.704838+00:00","updated_at":"2026-12-01T06:17:21.704838+00:00","credentials":[],"specialties":["\uc6e8\uc774\ud2b8 \ud2b8\ub808\uc774\ub2dd","\uc2a4\ucffc\ud2b8"],"published_at":"2026-12-01T06:17:21.704838+00:00","experience_summary":"\ub370\ubaa8 \uacbd\ub825: \uadfc\ub825 \ud2b8\ub808\uc774\ub2dd \ubc0f \uae30\ucd08 \ub3d9\uc791 \uc9c0\ub3c4","show_profile_image":false,"coaching_philosophy":"\ubb34\uac8c\ubcf4\ub2e4 \uba3c\uc800 \uc6c0\uc9c1\uc784\uc758 \uae30\uc900\uc744 \uc775\ud788\ub294 \uac83\uc744 \uc911\uc694\ud558\uac8c \uc0dd\uac01\ud569\ub2c8\ub2e4."}'::jsonb) AS r
ON CONFLICT (member_id) DO UPDATE SET specialties=EXCLUDED.specialties, experience_summary=EXCLUDED.experience_summary, bio=EXCLUDED.bio, coaching_philosophy=EXCLUDED.coaching_philosophy, credentials=EXCLUDED.credentials, published_at=EXCLUDED.published_at, show_profile_image=EXCLUDED.show_profile_image, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \uce74\ud504 \ub808\uc774\uc988","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\ucd08\uae09","key_points":"\ud558\uccb4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":null,"reference_id":"19e8d534-40ad-54ae-a77c-b5f9581457ae","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":12,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-personal-note-calf-raise.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ubcf5\uc2f1 \uc6d0\ud22c \ud380\uce58","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\uc911\uae09","key_points":"\uc804\uc2e0 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":null,"reference_id":"33f45ccc-0b94-57b4-8afe-748fca2a995b","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":30.467,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-pexels-boxing-5596532.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"3\uac15 \uc2a4\ucffc\ud2b8 \ub9c8\ubb34\ub9ac","hidden":false,"price_krw":0,"created_at":"2026-11-19T05:19:01.251389+00:00","difficulty":"TEST","key_points":null,"pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud14c\uc2a4\ud2b8\uc6a9 \uac00\uc0c1 \ud328\ud0a4\uc9c0\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc6b4\ub3d9 \ucd2c\uc601\uacfc YOLO \ubd84\uc11d\uc740 \uc9c4\ud589\ud558\uc9c0 \uc54a\uc558\uc2b5\ub2c8\ub2e4.","exercise_id":null,"reference_id":"44835d2f-5698-442b-b9a0-29feea669704","filming_guide":null,"duration_seconds":16.367,"filming_direction":"SIDE","processing_status":"READY","original_file_name":"demo-pexels-squat-8402111.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ub7f0\uc9c0 \uade0\ud615 \uc7a1\uae30","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\uc911\uae09","key_points":"\ud558\uccb4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":null,"reference_id":"50d0b1f7-3e44-5b78-8abc-a23cc67bf273","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":12,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-personal-note-lunge.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \uc694\uac00 \uc804\uc0ac \uc790\uc138","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\ucd08\uae09","key_points":"\uc2a4\ud2b8\ub808\uce6d \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":null,"reference_id":"51b60985-2795-5d20-8672-67b1bfba7c0f","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":9.066,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-pexels-warrior-pose-8480550.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ub370\ub4dc\ub9ac\ud504\ud2b8 \ud799\ud78c\uc9c0","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\uc911\uae09","key_points":"\ud558\uccb4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":null,"reference_id":"5931c10c-cb19-541d-b796-5e121352407b","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":13.567,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-pexels-deadlift-14180867.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ub364\ubca8 \uceec","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\ucd08\uae09","key_points":"\uc0c1\uccb4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":null,"reference_id":"5e96b168-00ff-5518-8fd8-c20e0400deeb","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":13.367,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-pexels-dumbbell-curl-4259088.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ubca4\ud2b8\uc624\ubc84 \ub85c\uc6b0","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\uc911\uae09","key_points":"\uc0c1\uccb4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":null,"reference_id":"677589b1-968f-5f0f-9a77-b79094b54d09","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":8.167,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-pexels-bent-over-row-4867634.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ubc84\ud53c \ud14c\uc2a4\ud2b8","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\uc911\uae09","key_points":"\uc804\uc2e0 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":null,"reference_id":"6a46c2e4-816e-51d2-9413-43f1544bcadb","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":25.833,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-pexels-burpee-8858142.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"2\uac15 \uc2a4\ucffc\ud2b8 \ud558\uac15 \ub3d9\uc791","hidden":false,"price_krw":0,"created_at":"2026-11-19T05:19:01.251389+00:00","difficulty":"TEST","key_points":null,"pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud14c\uc2a4\ud2b8\uc6a9 \uac00\uc0c1 \ud328\ud0a4\uc9c0\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc6b4\ub3d9 \ucd2c\uc601\uacfc YOLO \ubd84\uc11d\uc740 \uc9c4\ud589\ud558\uc9c0 \uc54a\uc558\uc2b5\ub2c8\ub2e4.","exercise_id":null,"reference_id":"6bf32346-a7e0-491c-a2d9-853eeeb1e7e0","filming_guide":null,"duration_seconds":16.1,"filming_direction":"SIDE","processing_status":"READY","original_file_name":"demo-pexels-squat-5034571.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \uc810\ud551\uc7ad","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\ucd08\uae09","key_points":"\uc804\uc2e0 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":null,"reference_id":"6fb0d2a5-ef81-5a19-accf-6e572832b3b5","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":10.067,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-pexels-jumping-jacks-8860805.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ud584\uc2a4\ud2b8\ub9c1 \uc2a4\ud2b8\ub808\uce6d","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\ucd08\uae09","key_points":"\uc2a4\ud2b8\ub808\uce6d \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:15:42.872596+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":null,"reference_id":"79e8cf25-1b2c-5bb1-95e5-d36e16392bad","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":14.4,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"VIDEO_PROYECTO_BLENDER.webm","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ub2e4\uc774\uc544\ubaac\ub4dc \ud478\uc2dc\uc5c5","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\uc911\uae09","key_points":"\uc0c1\uccb4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":"PUSHUP","reference_id":"8b43f3fa-7e60-5e6a-8028-df2bceb1f6ee","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":11.4,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-pexels-push-up-4804784.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"1\uac15 \uc2a4\ucffc\ud2b8 \uc900\ube44 \uc790\uc138","hidden":false,"price_krw":0,"created_at":"2026-11-19T05:19:01.251389+00:00","difficulty":"TEST","key_points":null,"pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud14c\uc2a4\ud2b8\uc6a9 \uac00\uc0c1 \ud328\ud0a4\uc9c0\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc6b4\ub3d9 \ucd2c\uc601\uacfc YOLO \ubd84\uc11d\uc740 \uc9c4\ud589\ud558\uc9c0 \uc54a\uc558\uc2b5\ub2c8\ub2e4.","exercise_id":null,"reference_id":"9ac07891-682e-4a32-97f6-910c49ff8d4e","filming_guide":null,"duration_seconds":12,"filming_direction":"SIDE","processing_status":"READY","original_file_name":"demo-personal-note-squat.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ub370\ub4dc\ubc84\uadf8 \ucf54\uc5b4","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\uc911\uae09","key_points":"\ucf54\uc5b4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":null,"reference_id":"9b6359ba-948f-5329-87f7-76b55368f7c8","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":25,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-smh-dead-bug.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ud50c\ub7ad\ud06c \uc790\uc138 \uc720\uc9c0","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\ucd08\uae09","key_points":"\ucf54\uc5b4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":"PLANK","reference_id":"9ca5ccd7-9e11-5b8e-a0e3-42dc255ff24f","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":12,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-personal-note-plank.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ud478\uc2dc\uc5c5 \uae30\ucd08","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\ucd08\uae09","key_points":"\uc0c1\uccb4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":"PUSHUP","reference_id":"9cc504e9-12ba-5d9e-a9ed-2f19523b76c5","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":12,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-personal-note-push-up.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"\uace0\ube14\ub9bf \uc2a4\ucffc\ud2b8","hidden":false,"price_krw":0,"created_at":"2026-11-17T08:44:25.137882+00:00","difficulty":null,"key_points":null,"pose_error":null,"updated_at":"2026-12-01T08:13:49.910944+00:00","access_mode":"FREE","description":null,"exercise_id":"SQUAT","reference_id":"a4ebefef-c2e6-4edd-90eb-8ae54cd87257","filming_guide":null,"duration_seconds":23.033,"filming_direction":"SIDE","processing_status":"READY","original_file_name":"Kettlebell_Goblet_Squat.webm","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ub364\ubca8 \uc204\ub354 \ud504\ub808\uc2a4","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\uc911\uae09","key_points":"\uc0c1\uccb4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":null,"reference_id":"ac8fd39e-0006-5f3f-aaa6-abdc47a97b7b","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":24.633,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-pexels-shoulder-press-4367541.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ud06c\ub7f0\uce58 \ub3d9\uc791","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\ucd08\uae09","key_points":"\ucf54\uc5b4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":null,"reference_id":"c97f9e34-cc95-5d54-8f80-19ad92c4e260","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":21.633,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-pexels-crunch-5469608.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \uc2a4\ucffc\ud2b8 \uae30\ucd08 \uc790\uc138","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\ucd08\uae09","key_points":"\ud558\uccb4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":"SQUAT","reference_id":"d24a0e78-a04a-56cd-bef2-3678e7bf568d","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":12,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-personal-note-squat.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \uc640\uc774\ub4dc \uc2a4\ucffc\ud2b8","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\ucd08\uae09","key_points":"\ud558\uccb4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":"SQUAT","reference_id":"d7ce29b8-75e5-56e0-bb42-0af2a0ced8d4","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":12,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-personal-note-wide-squat.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \ub9c8\uc6b4\ud2f4 \ud074\ub77c\uc774\uba38","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\uc911\uae09","key_points":"\uc804\uc2e0 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":"F257F32C7F3E4D57","reference_id":"e06251f7-ec8c-55b5-9b3f-d7796764c61b","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":9.833,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-pexels-mountain-climber-8401255.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.reference_videos (reference_id, expert_id, exercise_id, title, price_krw, processing_status, hidden, original_file_name, duration_seconds, created_at, pose_error, description, key_points, filming_guide, difficulty, filming_direction, publication_status, access_mode, updated_at)
SELECT r.reference_id, ctx.content_owner_id, r.exercise_id, r.title, r.price_krw, r.processing_status, r.hidden, r.original_file_name, r.duration_seconds, r.created_at, r.pose_error, r.description, r.key_points, r.filming_guide, r.difficulty, r.filming_direction, r.publication_status, r.access_mode, r.updated_at
FROM jsonb_populate_record(NULL::public.reference_videos, '{"title":"[\ub354\ubbf8] \uc0ac\uc774\ub4dc \ud50c\ub7ad\ud06c","hidden":false,"price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","difficulty":"\uc911\uae09","key_points":"\ucf54\uc5b4 \uc6b4\ub3d9 \uc608\uc2dc","pose_error":null,"updated_at":"2026-12-01T08:00:05.241434+00:00","access_mode":"PACKAGE_ONLY","description":"\ud654\uba74 \ud544\ud130 \ubc0f \uc7ac\uc0dd \ud14c\uc2a4\ud2b8 \uc804\uc6a9 \uc560\ub2c8\uba54\uc774\uc158 \uc608\uc2dc\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc804\ubb38\uac00 \ub3d9\uc791 \ubd84\uc11d \uc790\ub8cc\uac00 \uc544\ub2d9\ub2c8\ub2e4.","exercise_id":"PLANK","reference_id":"fe4f266a-335d-5524-ae0b-70353f669691","filming_guide":"\uc815\uba74 \u00b7 \uc560\ub2c8\uba54\uc774\uc158 \ud14c\uc2a4\ud2b8 \uc804\uc6a9","duration_seconds":8.6,"filming_direction":"FRONT","processing_status":"READY","original_file_name":"demo-pexels-side-plank-6023266.mp4","publication_status":"PUBLISHED"}'::jsonb) AS r
CROSS JOIN _motionbook_mock_seed_context AS ctx
ON CONFLICT (reference_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, exercise_id=EXCLUDED.exercise_id, title=EXCLUDED.title, price_krw=EXCLUDED.price_krw, processing_status=EXCLUDED.processing_status, hidden=EXCLUDED.hidden, original_file_name=EXCLUDED.original_file_name, duration_seconds=EXCLUDED.duration_seconds, created_at=EXCLUDED.created_at, pose_error=EXCLUDED.pose_error, description=EXCLUDED.description, key_points=EXCLUDED.key_points, filming_guide=EXCLUDED.filming_guide, difficulty=EXCLUDED.difficulty, filming_direction=EXCLUDED.filming_direction, publication_status=EXCLUDED.publication_status, access_mode=EXCLUDED.access_mode, updated_at=EXCLUDED.updated_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"0ddb487c-3879-54fd-87e4-448325185c03","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"3219cb06-dab9-5a46-b663-181de850ec57","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T01:13:42.382964+00:00","product_id":"4ae4ef80-b0e2-4241-a600-b9959ae0dc25","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"4e8d272b-b49c-5fe0-883c-153856172a0a","sale_active":true}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d","sale_active":true}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"596de855-177d-5676-afb7-0defc4ef104b","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"5ba0da10-3e3a-5559-8879-937afaae762e","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"5cedb62f-9fcf-56bb-a1e3-6123082f6602","sale_active":true}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"6491daea-572c-5805-abe5-83393acbe127","sale_active":true}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"667530f1-e8c5-5592-b0dd-2adc30cf3a81","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"93512fca-25ff-592f-bdea-7480630e9c3e","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"947886f6-142b-509b-b268-f630a9cb0f9e","sale_active":true}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-17T08:44:25.137882+00:00","product_id":"a4ebefef-c2e6-4edd-90eb-8ae54cd87257","sale_active":true}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"a4f3abb5-6ff2-50d3-a111-40f21699d09c","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"af631e8e-9199-54a5-b393-aebfa22c9128","sale_active":true}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"bde1a6f0-4e4a-5911-8c66-3ecedf2eab68","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"c672f18a-8b0a-5328-9ea1-635bb222d0d5","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"c835a5b0-f79d-5712-bcf2-28d68d32c41f","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"d10b412d-929f-586b-9dc4-97f3fc1466a9","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"e4059e29-bc60-5168-8162-6c7b460df31e","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"e4891a88-6a2e-5f0c-84d6-10f0a042ce5e","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.products (product_id, sale_active, created_at)
SELECT r.product_id, r.sale_active, r.created_at
FROM jsonb_populate_record(NULL::public.products, '{"created_at":"2026-11-20T03:24:07.94137+00:00","product_id":"e4db74d6-81a1-5460-b8e7-63f3cbd04f9e","sale_active":false}'::jsonb) AS r
ON CONFLICT (product_id) DO UPDATE SET sale_active=EXCLUDED.sale_active, created_at=EXCLUDED.created_at;

INSERT INTO public.video_packages (package_id, expert_id, title, description, price_krw, publication_status, created_at, updated_at)
SELECT r.package_id, r.expert_id, r.title, r.description, r.price_krw, r.publication_status, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.video_packages, '{"title":"[\ub354\ubbf8] \uc804\uc2e0 \uc720\uc0b0\uc18c 3\uc885","expert_id":"a1000000-0000-4000-8000-000000000003","price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","package_id":"0ddb487c-3879-54fd-87e4-448325185c03","updated_at":"2026-12-01T06:17:21.714622+00:00","description":"\ud544\ud130\u00b7\uac00\uaca9\u00b7\ud328\ud0a4\uc9c0\u00b7\ud398\uc774\uc9c0 \ud45c\uc2dc \ud14c\uc2a4\ud2b8\uc6a9 \uac00\uc0c1 \uc6b4\ub3d9 \ucf58\ud150\uce20\uc785\ub2c8\ub2e4.","publication_status":"PUBLISHED"}'::jsonb) AS r
ON CONFLICT (package_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, title=EXCLUDED.title, description=EXCLUDED.description, price_krw=EXCLUDED.price_krw, publication_status=EXCLUDED.publication_status, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.video_packages (package_id, expert_id, title, description, price_krw, publication_status, created_at, updated_at)
SELECT r.package_id, r.expert_id, r.title, r.description, r.price_krw, r.publication_status, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.video_packages, '{"title":"[\ub354\ubbf8] \ud558\uccb4 \uae30\ucd08 \uc644\uc131 3\uc885","expert_id":"e107566f-77ce-43c2-8a72-2d807a252441","price_krw":0,"created_at":"2026-11-20T03:24:07.94137+00:00","package_id":"3219cb06-dab9-5a46-b663-181de850ec57","updated_at":"2026-12-01T06:17:21.714361+00:00","description":"\ud544\ud130\u00b7\uac00\uaca9\u00b7\ud328\ud0a4\uc9c0\u00b7\ud398\uc774\uc9c0 \ud45c\uc2dc \ud14c\uc2a4\ud2b8\uc6a9 \uac00\uc0c1 \uc6b4\ub3d9 \ucf58\ud150\uce20\uc785\ub2c8\ub2e4.","publication_status":"PUBLISHED"}'::jsonb) AS r
ON CONFLICT (package_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, title=EXCLUDED.title, description=EXCLUDED.description, price_krw=EXCLUDED.price_krw, publication_status=EXCLUDED.publication_status, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.video_packages (package_id, expert_id, title, description, price_krw, publication_status, created_at, updated_at)
SELECT r.package_id, r.expert_id, r.title, r.description, r.price_krw, r.publication_status, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.video_packages, '{"title":"[\ud14c\uc2a4\ud2b8] \uc2a4\ucffc\ud2b8 3\uac15 \ud328\ud0a4\uc9c0 (\uac00\uc0c1 \ucf58\ud150\uce20)","expert_id":"e107566f-77ce-43c2-8a72-2d807a252441","price_krw":0,"created_at":"2026-11-19T05:19:01.251389+00:00","package_id":"4ae4ef80-b0e2-4241-a600-b9959ae0dc25","updated_at":"2026-12-01T06:17:21.714636+00:00","description":"\ud14c\uc2a4\ud2b8\uc6a9 \uac00\uc0c1 \ud328\ud0a4\uc9c0\uc785\ub2c8\ub2e4. \uc2e4\uc81c \uc6b4\ub3d9 \ucd2c\uc601\uacfc YOLO \ubd84\uc11d\uc740 \uc9c4\ud589\ud558\uc9c0 \uc54a\uc558\uc2b5\ub2c8\ub2e4.","publication_status":"PUBLISHED"}'::jsonb) AS r
ON CONFLICT (package_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, title=EXCLUDED.title, description=EXCLUDED.description, price_krw=EXCLUDED.price_krw, publication_status=EXCLUDED.publication_status, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.video_packages (package_id, expert_id, title, description, price_krw, publication_status, created_at, updated_at)
SELECT r.package_id, r.expert_id, r.title, r.description, r.price_krw, r.publication_status, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.video_packages, '{"title":"[\ub354\ubbf8] \uc0c1\uccb4 \uc785\ubb38 3\uc885","expert_id":"a1000000-0000-4000-8000-000000000005","price_krw":4900,"created_at":"2026-11-20T03:24:07.94137+00:00","package_id":"4e8d272b-b49c-5fe0-883c-153856172a0a","updated_at":"2026-12-01T06:17:21.714606+00:00","description":"\ud544\ud130\u00b7\uac00\uaca9\u00b7\ud328\ud0a4\uc9c0\u00b7\ud398\uc774\uc9c0 \ud45c\uc2dc \ud14c\uc2a4\ud2b8\uc6a9 \uac00\uc0c1 \uc6b4\ub3d9 \ucf58\ud150\uce20\uc785\ub2c8\ub2e4.","publication_status":"PUBLISHED"}'::jsonb) AS r
ON CONFLICT (package_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, title=EXCLUDED.title, description=EXCLUDED.description, price_krw=EXCLUDED.price_krw, publication_status=EXCLUDED.publication_status, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.video_packages (package_id, expert_id, title, description, price_krw, publication_status, created_at, updated_at)
SELECT r.package_id, r.expert_id, r.title, r.description, r.price_krw, r.publication_status, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.video_packages, '{"title":"[\ub354\ubbf8] \ucf54\uc5b4 \uc548\uc815\ud654 4\uc885","expert_id":"a1000000-0000-4000-8000-000000000002","price_krw":6900,"created_at":"2026-11-20T03:24:07.94137+00:00","package_id":"4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d","updated_at":"2026-12-01T06:17:21.714617+00:00","description":"\ud544\ud130\u00b7\uac00\uaca9\u00b7\ud328\ud0a4\uc9c0\u00b7\ud398\uc774\uc9c0 \ud45c\uc2dc \ud14c\uc2a4\ud2b8\uc6a9 \uac00\uc0c1 \uc6b4\ub3d9 \ucf58\ud150\uce20\uc785\ub2c8\ub2e4.","publication_status":"PUBLISHED"}'::jsonb) AS r
ON CONFLICT (package_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, title=EXCLUDED.title, description=EXCLUDED.description, price_krw=EXCLUDED.price_krw, publication_status=EXCLUDED.publication_status, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.video_packages (package_id, expert_id, title, description, price_krw, publication_status, created_at, updated_at)
SELECT r.package_id, r.expert_id, r.title, r.description, r.price_krw, r.publication_status, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.video_packages, '{"title":"[\ub354\ubbf8] \uc804\uc2e0 \uc2e4\uc804 \ub3c4\uc804 4\uc885","expert_id":"a1000000-0000-4000-8000-000000000006","price_krw":12900,"created_at":"2026-11-20T03:24:07.94137+00:00","package_id":"5cedb62f-9fcf-56bb-a1e3-6123082f6602","updated_at":"2026-12-01T06:17:21.714631+00:00","description":"\ud544\ud130\u00b7\uac00\uaca9\u00b7\ud328\ud0a4\uc9c0\u00b7\ud398\uc774\uc9c0 \ud45c\uc2dc \ud14c\uc2a4\ud2b8\uc6a9 \uac00\uc0c1 \uc6b4\ub3d9 \ucf58\ud150\uce20\uc785\ub2c8\ub2e4.","publication_status":"PUBLISHED"}'::jsonb) AS r
ON CONFLICT (package_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, title=EXCLUDED.title, description=EXCLUDED.description, price_krw=EXCLUDED.price_krw, publication_status=EXCLUDED.publication_status, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.video_packages (package_id, expert_id, title, description, price_krw, publication_status, created_at, updated_at)
SELECT r.package_id, r.expert_id, r.title, r.description, r.price_krw, r.publication_status, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.video_packages, '{"title":"[\ub354\ubbf8] \uc0c1\uccb4 \uadfc\ub825 \uc9d1\uc911 4\uc885","expert_id":"a1000000-0000-4000-8000-000000000005","price_krw":10900,"created_at":"2026-11-20T03:24:07.94137+00:00","package_id":"6491daea-572c-5805-abe5-83393acbe127","updated_at":"2026-12-01T06:17:21.714612+00:00","description":"\ud544\ud130\u00b7\uac00\uaca9\u00b7\ud328\ud0a4\uc9c0\u00b7\ud398\uc774\uc9c0 \ud45c\uc2dc \ud14c\uc2a4\ud2b8\uc6a9 \uac00\uc0c1 \uc6b4\ub3d9 \ucf58\ud150\uce20\uc785\ub2c8\ub2e4.","publication_status":"PUBLISHED"}'::jsonb) AS r
ON CONFLICT (package_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, title=EXCLUDED.title, description=EXCLUDED.description, price_krw=EXCLUDED.price_krw, publication_status=EXCLUDED.publication_status, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.video_packages (package_id, expert_id, title, description, price_krw, publication_status, created_at, updated_at)
SELECT r.package_id, r.expert_id, r.title, r.description, r.price_krw, r.publication_status, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.video_packages, '{"title":"[\ub354\ubbf8] \ud558\uccb4 \uadfc\ub825 \uc2ec\ud654 3\uc885","expert_id":"a1000000-0000-4000-8000-000000000005","price_krw":8900,"created_at":"2026-11-20T03:24:07.94137+00:00","package_id":"947886f6-142b-509b-b268-f630a9cb0f9e","updated_at":"2026-12-01T06:17:21.71459+00:00","description":"\ud544\ud130\u00b7\uac00\uaca9\u00b7\ud328\ud0a4\uc9c0\u00b7\ud398\uc774\uc9c0 \ud45c\uc2dc \ud14c\uc2a4\ud2b8\uc6a9 \uac00\uc0c1 \uc6b4\ub3d9 \ucf58\ud150\uce20\uc785\ub2c8\ub2e4.","publication_status":"PUBLISHED"}'::jsonb) AS r
ON CONFLICT (package_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, title=EXCLUDED.title, description=EXCLUDED.description, price_krw=EXCLUDED.price_krw, publication_status=EXCLUDED.publication_status, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.video_packages (package_id, expert_id, title, description, price_krw, publication_status, created_at, updated_at)
SELECT r.package_id, r.expert_id, r.title, r.description, r.price_krw, r.publication_status, r.created_at, r.updated_at
FROM jsonb_populate_record(NULL::public.video_packages, '{"title":"[\ub354\ubbf8] \uc694\uac00\uc640 \ud68c\ubcf5 3\uc885","expert_id":"a1000000-0000-4000-8000-000000000004","price_krw":5900,"created_at":"2026-11-20T03:24:07.94137+00:00","package_id":"af631e8e-9199-54a5-b393-aebfa22c9128","updated_at":"2026-12-01T06:17:21.714627+00:00","description":"\ud544\ud130\u00b7\uac00\uaca9\u00b7\ud328\ud0a4\uc9c0\u00b7\ud398\uc774\uc9c0 \ud45c\uc2dc \ud14c\uc2a4\ud2b8\uc6a9 \uac00\uc0c1 \uc6b4\ub3d9 \ucf58\ud150\uce20\uc785\ub2c8\ub2e4.","publication_status":"PUBLISHED"}'::jsonb) AS r
ON CONFLICT (package_id) DO UPDATE SET expert_id=EXCLUDED.expert_id, title=EXCLUDED.title, description=EXCLUDED.description, price_krw=EXCLUDED.price_krw, publication_status=EXCLUDED.publication_status, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"0ddb487c-3879-54fd-87e4-448325185c03","sort_order":0,"reference_id":"6a46c2e4-816e-51d2-9413-43f1544bcadb"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"0ddb487c-3879-54fd-87e4-448325185c03","sort_order":1,"reference_id":"e06251f7-ec8c-55b5-9b3f-d7796764c61b"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"0ddb487c-3879-54fd-87e4-448325185c03","sort_order":2,"reference_id":"6fb0d2a5-ef81-5a19-accf-6e572832b3b5"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"3219cb06-dab9-5a46-b663-181de850ec57","sort_order":0,"reference_id":"d24a0e78-a04a-56cd-bef2-3678e7bf568d"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"3219cb06-dab9-5a46-b663-181de850ec57","sort_order":1,"reference_id":"d7ce29b8-75e5-56e0-bb42-0af2a0ced8d4"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"3219cb06-dab9-5a46-b663-181de850ec57","sort_order":2,"reference_id":"19e8d534-40ad-54ae-a77c-b5f9581457ae"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"4ae4ef80-b0e2-4241-a600-b9959ae0dc25","sort_order":0,"reference_id":"9ac07891-682e-4a32-97f6-910c49ff8d4e"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"4ae4ef80-b0e2-4241-a600-b9959ae0dc25","sort_order":1,"reference_id":"6bf32346-a7e0-491c-a2d9-853eeeb1e7e0"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"4ae4ef80-b0e2-4241-a600-b9959ae0dc25","sort_order":2,"reference_id":"44835d2f-5698-442b-b9a0-29feea669704"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"4e8d272b-b49c-5fe0-883c-153856172a0a","sort_order":0,"reference_id":"9cc504e9-12ba-5d9e-a9ed-2f19523b76c5"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"4e8d272b-b49c-5fe0-883c-153856172a0a","sort_order":1,"reference_id":"5e96b168-00ff-5518-8fd8-c20e0400deeb"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"4e8d272b-b49c-5fe0-883c-153856172a0a","sort_order":2,"reference_id":"677589b1-968f-5f0f-9a77-b79094b54d09"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d","sort_order":0,"reference_id":"9ca5ccd7-9e11-5b8e-a0e3-42dc255ff24f"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d","sort_order":1,"reference_id":"fe4f266a-335d-5524-ae0b-70353f669691"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d","sort_order":2,"reference_id":"c97f9e34-cc95-5d54-8f80-19ad92c4e260"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d","sort_order":3,"reference_id":"9b6359ba-948f-5329-87f7-76b55368f7c8"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"5cedb62f-9fcf-56bb-a1e3-6123082f6602","sort_order":0,"reference_id":"5931c10c-cb19-541d-b796-5e121352407b"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"5cedb62f-9fcf-56bb-a1e3-6123082f6602","sort_order":1,"reference_id":"ac8fd39e-0006-5f3f-aaa6-abdc47a97b7b"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"5cedb62f-9fcf-56bb-a1e3-6123082f6602","sort_order":2,"reference_id":"6a46c2e4-816e-51d2-9413-43f1544bcadb"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"5cedb62f-9fcf-56bb-a1e3-6123082f6602","sort_order":3,"reference_id":"33f45ccc-0b94-57b4-8afe-748fca2a995b"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"6491daea-572c-5805-abe5-83393acbe127","sort_order":0,"reference_id":"9cc504e9-12ba-5d9e-a9ed-2f19523b76c5"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"6491daea-572c-5805-abe5-83393acbe127","sort_order":1,"reference_id":"8b43f3fa-7e60-5e6a-8028-df2bceb1f6ee"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"6491daea-572c-5805-abe5-83393acbe127","sort_order":2,"reference_id":"ac8fd39e-0006-5f3f-aaa6-abdc47a97b7b"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"6491daea-572c-5805-abe5-83393acbe127","sort_order":3,"reference_id":"677589b1-968f-5f0f-9a77-b79094b54d09"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"947886f6-142b-509b-b268-f630a9cb0f9e","sort_order":0,"reference_id":"d7ce29b8-75e5-56e0-bb42-0af2a0ced8d4"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"947886f6-142b-509b-b268-f630a9cb0f9e","sort_order":1,"reference_id":"50d0b1f7-3e44-5b78-8abc-a23cc67bf273"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"947886f6-142b-509b-b268-f630a9cb0f9e","sort_order":2,"reference_id":"5931c10c-cb19-541d-b796-5e121352407b"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"af631e8e-9199-54a5-b393-aebfa22c9128","sort_order":0,"reference_id":"19e8d534-40ad-54ae-a77c-b5f9581457ae"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"af631e8e-9199-54a5-b393-aebfa22c9128","sort_order":1,"reference_id":"51b60985-2795-5d20-8672-67b1bfba7c0f"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.video_package_items (package_id, reference_id, sort_order)
SELECT r.package_id, r.reference_id, r.sort_order
FROM jsonb_populate_record(NULL::public.video_package_items, '{"package_id":"af631e8e-9199-54a5-b393-aebfa22c9128","sort_order":2,"reference_id":"79e8cf25-1b2c-5bb1-95e5-d36e16392bad"}'::jsonb) AS r
ON CONFLICT (package_id, reference_id) DO UPDATE SET sort_order=EXCLUDED.sort_order;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"0ddb487c-3879-54fd-87e4-448325185c03","reference_id":"6a46c2e4-816e-51d2-9413-43f1544bcadb"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"0ddb487c-3879-54fd-87e4-448325185c03","reference_id":"6fb0d2a5-ef81-5a19-accf-6e572832b3b5"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"0ddb487c-3879-54fd-87e4-448325185c03","reference_id":"e06251f7-ec8c-55b5-9b3f-d7796764c61b"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"3219cb06-dab9-5a46-b663-181de850ec57","reference_id":"19e8d534-40ad-54ae-a77c-b5f9581457ae"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"3219cb06-dab9-5a46-b663-181de850ec57","reference_id":"d24a0e78-a04a-56cd-bef2-3678e7bf568d"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"3219cb06-dab9-5a46-b663-181de850ec57","reference_id":"d7ce29b8-75e5-56e0-bb42-0af2a0ced8d4"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"4ae4ef80-b0e2-4241-a600-b9959ae0dc25","reference_id":"44835d2f-5698-442b-b9a0-29feea669704"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"4ae4ef80-b0e2-4241-a600-b9959ae0dc25","reference_id":"6bf32346-a7e0-491c-a2d9-853eeeb1e7e0"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"4ae4ef80-b0e2-4241-a600-b9959ae0dc25","reference_id":"9ac07891-682e-4a32-97f6-910c49ff8d4e"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"4e8d272b-b49c-5fe0-883c-153856172a0a","reference_id":"5e96b168-00ff-5518-8fd8-c20e0400deeb"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"4e8d272b-b49c-5fe0-883c-153856172a0a","reference_id":"677589b1-968f-5f0f-9a77-b79094b54d09"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"4e8d272b-b49c-5fe0-883c-153856172a0a","reference_id":"9cc504e9-12ba-5d9e-a9ed-2f19523b76c5"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d","reference_id":"9b6359ba-948f-5329-87f7-76b55368f7c8"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d","reference_id":"9ca5ccd7-9e11-5b8e-a0e3-42dc255ff24f"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d","reference_id":"c97f9e34-cc95-5d54-8f80-19ad92c4e260"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d","reference_id":"fe4f266a-335d-5524-ae0b-70353f669691"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"596de855-177d-5676-afb7-0defc4ef104b","reference_id":"5931c10c-cb19-541d-b796-5e121352407b"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"5ba0da10-3e3a-5559-8879-937afaae762e","reference_id":"51b60985-2795-5d20-8672-67b1bfba7c0f"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"5cedb62f-9fcf-56bb-a1e3-6123082f6602","reference_id":"33f45ccc-0b94-57b4-8afe-748fca2a995b"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"5cedb62f-9fcf-56bb-a1e3-6123082f6602","reference_id":"5931c10c-cb19-541d-b796-5e121352407b"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"5cedb62f-9fcf-56bb-a1e3-6123082f6602","reference_id":"6a46c2e4-816e-51d2-9413-43f1544bcadb"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"5cedb62f-9fcf-56bb-a1e3-6123082f6602","reference_id":"ac8fd39e-0006-5f3f-aaa6-abdc47a97b7b"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"6491daea-572c-5805-abe5-83393acbe127","reference_id":"677589b1-968f-5f0f-9a77-b79094b54d09"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"6491daea-572c-5805-abe5-83393acbe127","reference_id":"8b43f3fa-7e60-5e6a-8028-df2bceb1f6ee"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"6491daea-572c-5805-abe5-83393acbe127","reference_id":"9cc504e9-12ba-5d9e-a9ed-2f19523b76c5"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"6491daea-572c-5805-abe5-83393acbe127","reference_id":"ac8fd39e-0006-5f3f-aaa6-abdc47a97b7b"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"667530f1-e8c5-5592-b0dd-2adc30cf3a81","reference_id":"677589b1-968f-5f0f-9a77-b79094b54d09"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"93512fca-25ff-592f-bdea-7480630e9c3e","reference_id":"d7ce29b8-75e5-56e0-bb42-0af2a0ced8d4"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"947886f6-142b-509b-b268-f630a9cb0f9e","reference_id":"50d0b1f7-3e44-5b78-8abc-a23cc67bf273"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"947886f6-142b-509b-b268-f630a9cb0f9e","reference_id":"5931c10c-cb19-541d-b796-5e121352407b"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"947886f6-142b-509b-b268-f630a9cb0f9e","reference_id":"d7ce29b8-75e5-56e0-bb42-0af2a0ced8d4"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"a4ebefef-c2e6-4edd-90eb-8ae54cd87257","reference_id":"a4ebefef-c2e6-4edd-90eb-8ae54cd87257"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"a4f3abb5-6ff2-50d3-a111-40f21699d09c","reference_id":"8b43f3fa-7e60-5e6a-8028-df2bceb1f6ee"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"af631e8e-9199-54a5-b393-aebfa22c9128","reference_id":"19e8d534-40ad-54ae-a77c-b5f9581457ae"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"af631e8e-9199-54a5-b393-aebfa22c9128","reference_id":"51b60985-2795-5d20-8672-67b1bfba7c0f"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"af631e8e-9199-54a5-b393-aebfa22c9128","reference_id":"79e8cf25-1b2c-5bb1-95e5-d36e16392bad"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"bde1a6f0-4e4a-5911-8c66-3ecedf2eab68","reference_id":"50d0b1f7-3e44-5b78-8abc-a23cc67bf273"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"c672f18a-8b0a-5328-9ea1-635bb222d0d5","reference_id":"33f45ccc-0b94-57b4-8afe-748fca2a995b"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"c835a5b0-f79d-5712-bcf2-28d68d32c41f","reference_id":"6a46c2e4-816e-51d2-9413-43f1544bcadb"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"d10b412d-929f-586b-9dc4-97f3fc1466a9","reference_id":"fe4f266a-335d-5524-ae0b-70353f669691"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"e4059e29-bc60-5168-8162-6c7b460df31e","reference_id":"5e96b168-00ff-5518-8fd8-c20e0400deeb"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"e4891a88-6a2e-5f0c-84d6-10f0a042ce5e","reference_id":"ac8fd39e-0006-5f3f-aaa6-abdc47a97b7b"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

INSERT INTO public.product_videos (product_id, reference_id)
SELECT r.product_id, r.reference_id
FROM jsonb_populate_record(NULL::public.product_videos, '{"product_id":"e4db74d6-81a1-5460-b8e7-63f3cbd04f9e","reference_id":"9b6359ba-948f-5329-87f7-76b55368f7c8"}'::jsonb) AS r
ON CONFLICT (product_id, reference_id) DO NOTHING;

-- Keep the seed self-checkable: every expected record must be present after migration.
DO $$
BEGIN
    IF (SELECT count(*) FROM public.members WHERE member_id IN ('a1000000-0000-4000-8000-000000000002'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,'a1000000-0000-4000-8000-000000000005'::uuid,'a1000000-0000-4000-8000-000000000006'::uuid,'e107566f-77ce-43c2-8a72-2d807a252441'::uuid)) <> 6 THEN
        RAISE EXCEPTION 'Expert mock seed expected 6 members';
    END IF;
    IF (SELECT count(*) FROM public.expert_public_profiles WHERE member_id IN ('a1000000-0000-4000-8000-000000000002'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,'a1000000-0000-4000-8000-000000000005'::uuid,'a1000000-0000-4000-8000-000000000006'::uuid,'e107566f-77ce-43c2-8a72-2d807a252441'::uuid)) <> 6 THEN
        RAISE EXCEPTION 'Expert mock seed expected 6 public profiles';
    END IF;
    IF (SELECT count(*) FROM public.video_packages WHERE package_id IN ('0ddb487c-3879-54fd-87e4-448325185c03'::uuid,'3219cb06-dab9-5a46-b663-181de850ec57'::uuid,'4ae4ef80-b0e2-4241-a600-b9959ae0dc25'::uuid,'4e8d272b-b49c-5fe0-883c-153856172a0a'::uuid,'4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d'::uuid,'5cedb62f-9fcf-56bb-a1e3-6123082f6602'::uuid,'6491daea-572c-5805-abe5-83393acbe127'::uuid,'947886f6-142b-509b-b268-f630a9cb0f9e'::uuid,'af631e8e-9199-54a5-b393-aebfa22c9128'::uuid)) <> 9 THEN
        RAISE EXCEPTION 'Expert mock seed expected 9 packages';
    END IF;
    IF (SELECT count(*) FROM public.reference_videos WHERE reference_id IN ('19e8d534-40ad-54ae-a77c-b5f9581457ae'::uuid,'33f45ccc-0b94-57b4-8afe-748fca2a995b'::uuid,'44835d2f-5698-442b-b9a0-29feea669704'::uuid,'50d0b1f7-3e44-5b78-8abc-a23cc67bf273'::uuid,'51b60985-2795-5d20-8672-67b1bfba7c0f'::uuid,'5931c10c-cb19-541d-b796-5e121352407b'::uuid,'5e96b168-00ff-5518-8fd8-c20e0400deeb'::uuid,'677589b1-968f-5f0f-9a77-b79094b54d09'::uuid,'6a46c2e4-816e-51d2-9413-43f1544bcadb'::uuid,'6bf32346-a7e0-491c-a2d9-853eeeb1e7e0'::uuid,'6fb0d2a5-ef81-5a19-accf-6e572832b3b5'::uuid,'79e8cf25-1b2c-5bb1-95e5-d36e16392bad'::uuid,'8b43f3fa-7e60-5e6a-8028-df2bceb1f6ee'::uuid,'9ac07891-682e-4a32-97f6-910c49ff8d4e'::uuid,'9b6359ba-948f-5329-87f7-76b55368f7c8'::uuid,'9ca5ccd7-9e11-5b8e-a0e3-42dc255ff24f'::uuid,'9cc504e9-12ba-5d9e-a9ed-2f19523b76c5'::uuid,'a4ebefef-c2e6-4edd-90eb-8ae54cd87257'::uuid,'ac8fd39e-0006-5f3f-aaa6-abdc47a97b7b'::uuid,'c97f9e34-cc95-5d54-8f80-19ad92c4e260'::uuid,'d24a0e78-a04a-56cd-bef2-3678e7bf568d'::uuid,'d7ce29b8-75e5-56e0-bb42-0af2a0ced8d4'::uuid,'e06251f7-ec8c-55b5-9b3f-d7796764c61b'::uuid,'fe4f266a-335d-5524-ae0b-70353f669691'::uuid)) <> 24 THEN
        RAISE EXCEPTION 'Expert mock seed expected 24 reference videos';
    END IF;
    IF (SELECT count(*) FROM public.video_package_items i WHERE i.package_id IN ('0ddb487c-3879-54fd-87e4-448325185c03'::uuid,'3219cb06-dab9-5a46-b663-181de850ec57'::uuid,'4ae4ef80-b0e2-4241-a600-b9959ae0dc25'::uuid,'4e8d272b-b49c-5fe0-883c-153856172a0a'::uuid,'4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d'::uuid,'5cedb62f-9fcf-56bb-a1e3-6123082f6602'::uuid,'6491daea-572c-5805-abe5-83393acbe127'::uuid,'947886f6-142b-509b-b268-f630a9cb0f9e'::uuid,'af631e8e-9199-54a5-b393-aebfa22c9128'::uuid)) <> 30 THEN
        RAISE EXCEPTION 'Expert mock seed expected 30 package-video relations';
    END IF;
    IF (SELECT count(*) FROM public.product_videos pv WHERE pv.product_id IN ('0ddb487c-3879-54fd-87e4-448325185c03'::uuid,'3219cb06-dab9-5a46-b663-181de850ec57'::uuid,'4ae4ef80-b0e2-4241-a600-b9959ae0dc25'::uuid,'4e8d272b-b49c-5fe0-883c-153856172a0a'::uuid,'4fc4c435-4dfc-5e1b-b973-d3f6eb5f999d'::uuid,'596de855-177d-5676-afb7-0defc4ef104b'::uuid,'5ba0da10-3e3a-5559-8879-937afaae762e'::uuid,'5cedb62f-9fcf-56bb-a1e3-6123082f6602'::uuid,'6491daea-572c-5805-abe5-83393acbe127'::uuid,'667530f1-e8c5-5592-b0dd-2adc30cf3a81'::uuid,'93512fca-25ff-592f-bdea-7480630e9c3e'::uuid,'947886f6-142b-509b-b268-f630a9cb0f9e'::uuid,'a4ebefef-c2e6-4edd-90eb-8ae54cd87257'::uuid,'a4f3abb5-6ff2-50d3-a111-40f21699d09c'::uuid,'af631e8e-9199-54a5-b393-aebfa22c9128'::uuid,'bde1a6f0-4e4a-5911-8c66-3ecedf2eab68'::uuid,'c672f18a-8b0a-5328-9ea1-635bb222d0d5'::uuid,'c835a5b0-f79d-5712-bcf2-28d68d32c41f'::uuid,'d10b412d-929f-586b-9dc4-97f3fc1466a9'::uuid,'e4059e29-bc60-5168-8162-6c7b460df31e'::uuid,'e4891a88-6a2e-5f0c-84d6-10f0a042ce5e'::uuid,'e4db74d6-81a1-5460-b8e7-63f3cbd04f9e'::uuid)) <> 43 THEN
        RAISE EXCEPTION 'Expert mock seed expected 43 product-video relations';
    END IF;
END $$;
