package com.motionbook.auth;

import com.motionbook.PoseAnalysisService;
import com.motionbook.VideoFiles;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import javax.imageio.ImageIO;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@EnabledIfEnvironmentVariable(named = "MOTIONBOOK_EXPERT_APPLICATION_PG_TEST", matches = "true")
@SpringBootTest(properties = {
    "motionbook.upload-dir=target/expert-application-test/uploads",
    "motionbook.data-dir=target/expert-application-test/data",
    "motionbook.purchases.demo-enabled=true"
})
class ExpertApplicationPostgresTest {
    private static final String APPLICATIONS = "/api/expert-applications";
    private static final String ADMIN = "/api/admin/expert-applications";
    private static final String HEADER = "X-MotionBook-Auth";
    private static final String REFERENCES = "/api/experts/me/references";
    private static final String PACKAGES = "/api/experts/me/packages";
    private static final String PRODUCTS = "/api/experts/me/products/by-reference/";

    @DynamicPropertySource
    static void restrictDatabase(DynamicPropertyRegistry properties) {
        String url = System.getenv("MOTIONBOOK_DB_URL");
        assertNotNull(url);
        assertTrue(url.matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/motionbook_expert_application_test"));
        properties.add("spring.datasource.url", () -> url);
    }

    @Autowired JdbcTemplate db;
    @Autowired WebApplicationContext context;
    @MockitoBean VideoFiles videoFiles;
    @MockitoBean PoseAnalysisService pose;
    @TempDir Path temp;

    private final UUID user = UUID.randomUUID(), other = UUID.randomUUID(), admin = UUID.randomUUID();
    private MockMvc mvc;

    @BeforeEach
    void createMembers() {
        assertEquals("motionbook_expert_application_test", db.queryForObject("SELECT current_database()", String.class));
        assertEquals(java.util.List.of("1", "2", "3", "4", "5", "6", "7", "8", "9",
            "10", "11", "12", "13", "14", "15", "16", "17", "18"), db.queryForList("""
            SELECT version FROM flyway_schema_history
            WHERE success AND version IS NOT NULL
            ORDER BY installed_rank LIMIT 18
            """, String.class));
        assertEquals(1, db.queryForObject("""
            SELECT count(*) FROM flyway_schema_history WHERE version = '19' AND success
            """, Integer.class));
        assertEquals(1, db.queryForObject("""
            SELECT count(*) FROM flyway_schema_history WHERE version = '24' AND success
            """, Integer.class));
        assertEquals(38, db.queryForObject("SELECT max(version::int) FROM flyway_schema_history WHERE success", Integer.class));
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
        member(user, "USER");
        member(other, "USER");
        member(admin, "ADMIN");
    }

    @Test
    void submissionAndHistoryUseOnlyTheAuthenticatedMember() throws Exception {
        mvc.perform(get(APPLICATIONS + "/me").session(session(user))).andExpect(status().isOk())
            .andExpect(jsonPath("$.role").value("USER"))
            .andExpect(jsonPath("$.qualificationStatus").value("NONE"));
        UUID id = submit(user);
        mvc.perform(get(APPLICATIONS + "/me").session(session(user))).andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(jsonPath("$.latestApplication.applicationId").value(id.toString()));
        mvc.perform(get(APPLICATIONS + "/me/history").session(session(user)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].applicationId").value(id.toString()))
            .andExpect(jsonPath("$.items[0].reviewedBy").doesNotExist());
        mvc.perform(get(APPLICATIONS + "/me/history").param("memberId", user.toString()).session(session(other)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(get(APPLICATIONS + "/me").param("memberId", user.toString()).session(session(other)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.latestApplication").doesNotExist());
        mvc.perform(get(ADMIN + "/" + id).session(session(other))).andExpect(status().isForbidden());
        assertEquals(user, db.queryForObject(
            "SELECT member_id FROM expert_applications WHERE application_id = ?", UUID.class, id));
    }

    @Test
    void anonymousRequestsAndNonAdminReviewAreBlocked() throws Exception {
        mvc.perform(post(APPLICATIONS).header(HEADER, "1")).andExpect(status().isUnauthorized());
        mvc.perform(get(APPLICATIONS + "/me")).andExpect(status().isUnauthorized());
        mvc.perform(get(APPLICATIONS + "/me/history")).andExpect(status().isUnauthorized());
        mvc.perform(get(ADMIN)).andExpect(status().isUnauthorized());
        mvc.perform(post(APPLICATIONS).session(session(user))).andExpect(status().isForbidden());
        UUID id = submit(user);
        mvc.perform(get(ADMIN).session(session(user))).andExpect(status().isForbidden());
        mvc.perform(get(ADMIN + "/" + id).session(session(user))).andExpect(status().isForbidden());
        mvc.perform(post(ADMIN + "/" + id + "/approve").header(HEADER, "1"))
            .andExpect(status().isUnauthorized());
        mvc.perform(post(ADMIN + "/" + id + "/approve").session(session(other)).header(HEADER, "1"))
            .andExpect(status().isForbidden());
        mvc.perform(post(ADMIN + "/" + id + "/reject").session(session(admin)).header(HEADER, "1")
            .header("Sec-Fetch-Site", "cross-site")).andExpect(status().isForbidden());
        assertEquals("PENDING", statusOf(id));
    }

    @Test
    void approvalCreatesQualificationWithoutChangingOrdinaryRole() throws Exception {
        UUID id = submit(user);
        mvc.perform(get(ADMIN).session(session(admin)).param("size", "1"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.items").isArray());
        mvc.perform(get(ADMIN + "/" + id).session(session(admin)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.memberId").value(user.toString()));
        mvc.perform(post(ADMIN + "/" + id + "/approve").session(session(admin)).header(HEADER, "1")
            .contentType("application/json").content("{\"reviewedBy\":\"" + other + "\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPROVED"))
            .andExpect(jsonPath("$.reviewedBy").value(admin.toString()));
        assertEquals(1, db.queryForObject("""
            SELECT count(*) FROM members
            WHERE member_id = ? AND qualification_application_id = ? AND qualification_status = 'ACTIVE'
              AND qualification_source = 'ADMIN_APPROVAL'
            """, Integer.class, user, id));
        assertEquals("USER", db.queryForObject("SELECT role FROM members WHERE member_id = ?", String.class, user));
        mvc.perform(get(APPLICATIONS + "/me").session(session(user))).andExpect(status().isOk())
            .andExpect(jsonPath("$.qualificationStatus").value("ACTIVE"))
            .andExpect(jsonPath("$.latestApplication.status").value("APPROVED"));
        mvc.perform(post(APPLICATIONS).session(session(user)).header(HEADER, "1"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("QUALIFICATION_ACTIVE"));
        mvc.perform(post(ADMIN + "/" + id + "/approve").session(session(admin)).header(HEADER, "1"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("APPLICATION_ALREADY_REVIEWED"));
    }

    @Test
    void pendingAndRejectedSubmissionsAreHandledSeparately() throws Exception {
        UUID rejectedId = submit(user);
        mvc.perform(post(APPLICATIONS).session(session(user)).header(HEADER, "1"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("APPLICATION_PENDING"));
        mvc.perform(post(ADMIN + "/" + rejectedId + "/reject").session(session(admin)).header(HEADER, "1"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REJECTED"));
        assertEquals(0, qualificationCount(user));

        var response = mvc.perform(post(APPLICATIONS).session(session(user)).header(HEADER, "1"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("PENDING"))
            .andExpect(jsonPath("$.previousApplicationId").value(rejectedId.toString()))
            .andExpect(jsonPath("$.reapplicationSource").value("MEMBER"))
            .andExpect(jsonPath("$.reviewedBy").doesNotExist())
            .andReturn();
        UUID reapplicationId = jsonId(response.getResponse().getContentAsString(), "applicationId");

        assertNotEquals(rejectedId, reapplicationId);
        assertEquals("REJECTED", statusOf(rejectedId));
        assertEquals("PENDING", statusOf(reapplicationId));
        mvc.perform(post(APPLICATIONS).session(session(user)).header(HEADER, "1"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("APPLICATION_PENDING"));
        mvc.perform(get(APPLICATIONS + "/me").session(session(user))).andExpect(status().isOk())
            .andExpect(jsonPath("$.latestApplication.applicationId").value(reapplicationId.toString()))
            .andExpect(jsonPath("$.latestApplication.status").value("PENDING"));
        mvc.perform(get(APPLICATIONS + "/me/history").session(session(user))).andExpect(status().isOk())
            .andExpect(jsonPath("$.items.length()").value(2))
            .andExpect(jsonPath("$.items[0].applicationId").value(reapplicationId.toString()))
            .andExpect(jsonPath("$.items[0].previousApplicationId").value(rejectedId.toString()))
            .andExpect(jsonPath("$.items[1].applicationId").value(rejectedId.toString()))
            .andExpect(jsonPath("$.items[1].status").value("REJECTED"));
    }

    @Test
    void administratorCanCreateANewReviewCycleWithoutChangingTheRejectedRecord() throws Exception {
        UUID rejectedId = submit(user);
        mvc.perform(post(ADMIN + "/" + rejectedId + "/reject").session(session(admin)).header(HEADER, "1"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REJECTED"));

        String rejectedList = mvc.perform(get(ADMIN).session(session(admin)).param("status", "REJECTED"))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertTrue(rejectedList.contains(rejectedId.toString()));
        mvc.perform(get(ADMIN).session(session(admin)).param("status", "UNKNOWN"))
            .andExpect(status().isBadRequest());

        mvc.perform(post(ADMIN + "/" + rejectedId + "/reapply").header(HEADER, "1"))
            .andExpect(status().isUnauthorized());
        mvc.perform(post(ADMIN + "/" + rejectedId + "/reapply").session(session(user)).header(HEADER, "1"))
            .andExpect(status().isForbidden());
        mvc.perform(post(ADMIN + "/" + rejectedId + "/reapply").session(session(admin)).header(HEADER, "1")
            .header("Sec-Fetch-Site", "cross-site"))
            .andExpect(status().isForbidden());

        var response = mvc.perform(post(ADMIN + "/" + rejectedId + "/reapply")
            .session(session(admin)).header(HEADER, "1"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("PENDING"))
            .andExpect(jsonPath("$.previousApplicationId").value(rejectedId.toString()))
            .andExpect(jsonPath("$.reopenedBy").value(admin.toString()))
            .andExpect(jsonPath("$.reapplicationSource").value("ADMIN"))
            .andReturn();
        UUID reapplicationId = jsonId(response.getResponse().getContentAsString(), "applicationId");

        assertEquals("REJECTED", statusOf(rejectedId));
        assertEquals("PENDING", statusOf(reapplicationId));
        mvc.perform(get(ADMIN).session(session(admin)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items").isArray());
        mvc.perform(post(ADMIN + "/" + rejectedId + "/reapply").session(session(admin)).header(HEADER, "1"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("APPLICATION_PENDING"));
        mvc.perform(post(ADMIN + "/" + reapplicationId + "/reapply").session(session(admin)).header(HEADER, "1"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("APPLICATION_NOT_REJECTED"));
    }

    @Test
    void onlyOneConflictingReviewCommits() throws Exception {
        UUID id = submit(user);
        var pool = Executors.newFixedThreadPool(2);
        var ready = new CountDownLatch(2);
        var start = new CountDownLatch(1);
        try {
            var attempts = List.of("approve", "reject").stream().map(decision -> pool.submit(() -> {
                ready.countDown();
                assertTrue(start.await(10, TimeUnit.SECONDS));
                return mvc.perform(post(ADMIN + "/" + id + "/" + decision)
                    .session(session(admin)).header(HEADER, "1")).andReturn().getResponse().getStatus();
            })).toList();
            assertTrue(ready.await(10, TimeUnit.SECONDS));
            start.countDown();
            int first = attempts.get(0).get(10, TimeUnit.SECONDS);
            int second = attempts.get(1).get(10, TimeUnit.SECONDS);
            assertEquals(List.of(200, 409), List.of(first, second).stream().sorted().toList());
            assertEquals(first == 200 ? "APPROVED" : "REJECTED", statusOf(id));
            assertEquals(first == 200 ? 1 : 0, qualificationCount(user));
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void failedQualificationInsertRollsBackTheReview() throws Exception {
        UUID id = submit(user);
        db.update("""
            UPDATE members SET qualification_status='REVOKED', qualification_source='LEGACY_ROLE',
                qualification_application_status='APPROVED', qualification_granted_at=now(),
                qualification_updated_at=now() WHERE member_id=?
            """, user);
        mvc.perform(post(ADMIN + "/" + id + "/approve").session(session(admin)).header(HEADER, "1"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("QUALIFICATION_EXISTS"));
        assertEquals("PENDING", statusOf(id));
        assertNull(db.queryForObject("SELECT reviewed_by FROM expert_applications WHERE application_id = ?", UUID.class, id));
        assertNull(db.queryForObject("SELECT reviewed_at FROM expert_applications WHERE application_id = ?",
            java.time.OffsetDateTime.class, id));
        assertEquals("REVOKED", db.queryForObject(
            "SELECT qualification_status FROM members WHERE member_id = ?", String.class, user));
    }

    @Test
    void revokedExpertKeepsExistingSalesAndBuyerEntitlementUntilRefund() throws Exception {
        UUID legacy = UUID.randomUUID(), video = UUID.randomUUID(), pkg = UUID.randomUUID(), purchase = UUID.randomUUID();
        member(legacy, "EXPERT");
        var seller = session(legacy);
        var buyer = session(user);
        db.update("""
            UPDATE members SET qualification_status='ACTIVE', qualification_source='LEGACY_ROLE',
                qualification_application_status='APPROVED', qualification_granted_at=now(),
                qualification_updated_at=now() WHERE member_id=?
            """, legacy);
        db.update("""
            INSERT INTO reference_videos(reference_id, expert_id, exercise_id, title, original_file_name,
                duration_seconds, processing_status, publication_status, access_mode)
            VALUES (?, ?, 'PLANK', 'Expert application fixture', 'sample.mp4', 10, 'READY', 'PUBLISHED', 'PACKAGE_ONLY')
            """, video, legacy);
        db.update("INSERT INTO products(product_id) VALUES (?)", pkg);
        db.update("""
            UPDATE products SET expert_id=?,title='Existing',price_krw=5000,description='',publication_status='PUBLISHED',package_created_at=now(),package_updated_at=now() WHERE product_id=?
            """, legacy, pkg);
        db.update("INSERT INTO product_videos(product_id, reference_id, sort_order) VALUES (?, ?, 0)", pkg, video);
        db.update("""
            INSERT INTO purchases(purchase_id, member_id, product_id, amount_krw, status)
            VALUES (?, ?, ?, 5000, 'COMPLETED')
            """, purchase, user, pkg);
        mvc.perform(get("/api/auth/account/expert").session(seller)).andExpect(status().isOk());
        db.update("UPDATE members SET qualification_status='REVOKED', qualification_updated_at=now() WHERE member_id = ?", legacy);
        mvc.perform(get("/api/auth/account/expert").session(seller)).andExpect(status().isForbidden());
        mvc.perform(patch(PACKAGES + "/" + pkg + "/price").session(seller).header(HEADER, "1")
            .contentType("application/json").content("{\"priceKrw\":9000}")).andExpect(status().isForbidden());
        mvc.perform(get("/api/experts/me/sales").session(seller)).andExpect(status().isOk())
            .andExpect(jsonPath("$[0].purchaseId").value(purchase.toString()));
        mvc.perform(get("/api/experts/me/sales")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/experts/me/sales").session(session(other))).andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(0));

        String entitlement = "/api/references/" + video + "/entitlement";
        String access = "/api/references/" + video + "/access";
        mvc.perform(get(entitlement).session(buyer)).andExpect(status().isOk())
            .andExpect(jsonPath("$.entitled").value(true));
        mvc.perform(get(access).session(buyer)).andExpect(status().isOk())
            .andExpect(jsonPath("$.accessible").value(true));
        Path clip = Files.write(temp.resolve("purchased.mp4"), new byte[] {1, 2, 3});
        when(videoFiles.find(video, "references")).thenReturn(clip);
        mvc.perform(get("/api/packages/" + pkg + "/videos/" + video + "/stream").session(buyer))
            .andExpect(status().isOk());
        assertEquals(legacy, db.queryForObject("SELECT expert_id FROM reference_videos WHERE reference_id = ?", UUID.class, video));
        assertEquals(legacy, db.queryForObject("SELECT expert_id FROM products WHERE product_id = ?", UUID.class, pkg));
        assertEquals(user, db.queryForObject("SELECT member_id FROM purchases WHERE purchase_id = ?", UUID.class, purchase));
        assertEquals("COMPLETED", db.queryForObject("SELECT status FROM purchases WHERE purchase_id = ?", String.class, purchase));
        mvc.perform(post("/api/purchases/" + purchase + "/refund").session(buyer).header(HEADER, "1")
            .contentType("application/json").content("{\"refundReason\":\"ACCIDENTAL_PURCHASE\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REFUNDED"));
        mvc.perform(get(entitlement).session(buyer)).andExpect(status().isOk())
            .andExpect(jsonPath("$.entitled").value(false));
        mvc.perform(get(access).session(buyer)).andExpect(status().isOk())
            .andExpect(jsonPath("$.accessible").value(false));
    }

    @Test
    void approvalAllowsActivityInTheSameSessionWithoutChangingRole() throws Exception {
        var applicant = session(user);
        mvc.perform(get("/api/auth/account/expert")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/auth/account/expert").session(applicant)).andExpect(status().isForbidden());
        UUID id = submit(user);
        mvc.perform(get(PACKAGES).session(applicant)).andExpect(status().isForbidden());

        approve(id);
        mvc.perform(get("/api/auth/account/expert").session(applicant)).andExpect(status().isOk())
            .andExpect(jsonPath("$.memberId").value(user.toString()))
            .andExpect(jsonPath("$.role").value("USER"));
        mvc.perform(get(PACKAGES).session(applicant)).andExpect(status().isOk());
        mvc.perform(get(ADMIN).session(applicant)).andExpect(status().isForbidden());

        db.update("UPDATE members SET qualification_status='REVOKED', qualification_updated_at=now() WHERE member_id = ?", user);
        mvc.perform(get(PACKAGES).session(applicant)).andExpect(status().isForbidden());
        mvc.perform(multipart(REFERENCES).file(new MockMultipartFile("video", new byte[] {1, 2, 3}))
            .session(applicant).header(HEADER, "1").param("expertId", user.toString())
            .param("title", "Revoked upload").param("priceKrw", "0")
            .param("newExerciseName", "Plank").param("filmingDirection", "SIDE"))
            .andExpect(status().isForbidden());
        mvc.perform(get("/api/auth/me").session(applicant)).andExpect(status().isOk())
            .andExpect(jsonPath("$.role").value("USER"));
    }

    @Test
    void approvedUserManagesOwnVideoAndPackageButCannotSellPackageVideoIndividually() throws Exception {
        approve(submit(user));
        var owner = session(user);
        Path clip = Files.write(temp.resolve("test.mp4"), new byte[] {1, 2, 3});
        when(videoFiles.save(any(), any(), eq("references")))
            .thenReturn(new VideoFiles.Saved(clip, "test.mp4", 10));
        var upload = new MockMultipartFile("video", "test.mp4", "video/mp4", new byte[] {1, 2, 3});
        var created = mvc.perform(multipart(REFERENCES).file(upload).session(owner).header(HEADER, "1")
            .param("expertId", user.toString()).param("newExerciseName", "Plank")
            .param("title", "My reference").param("priceKrw", "5000").param("filmingDirection", "SIDE"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.expertId").value(user.toString()))
            .andReturn().getResponse().getContentAsString();
        UUID video = jsonId(created, "referenceId");
        when(videoFiles.find(video, "references")).thenReturn(clip);
        assertEquals(user, db.queryForObject(
            "SELECT expert_id FROM reference_videos WHERE reference_id = ?", UUID.class, video));

        mvc.perform(get(REFERENCES).session(owner).param("expertId", user.toString()))
            .andExpect(status().isOk()).andExpect(jsonPath("$[0].referenceId").value(video.toString()));
        mvc.perform(get(REFERENCES + "/" + video + "/video").session(owner).param("expertId", user.toString()))
            .andExpect(status().isOk());
        mvc.perform(patch(REFERENCES + "/" + video).session(owner).header(HEADER, "1")
            .param("expertId", user.toString()).contentType("application/json").content("{\"title\":\"Updated\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.title").value("Updated"));
        mvc.perform(get("/api/experts/me/video-status").session(owner))
            .andExpect(status().isOk()).andExpect(jsonPath("$[0].reference_id").value(video.toString()));
        mvc.perform(multipart(REFERENCES + "/" + video + "/thumbnail").file(thumbnail())
            .session(owner).header(HEADER, "1")).andExpect(status().isNoContent());

        db.update("UPDATE reference_videos SET processing_status = 'READY' WHERE reference_id = ?", video);
        mvc.perform(put(REFERENCES + "/" + video + "/publication").session(owner).header(HEADER, "1")
            .contentType("application/json").content("{\"published\":false}")).andExpect(status().isOk());
        mvc.perform(post(REFERENCES + "/" + video + "/publish").session(owner).header(HEADER, "1"))
            .andExpect(status().isOk());
        mvc.perform(put(REFERENCES + "/" + video + "/sale").session(owner).header(HEADER, "1")
            .contentType("application/json").content("{\"priceKrw\":5500}")).andExpect(status().isOk());
        mvc.perform(get(PRODUCTS + video).session(owner)).andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("UNREGISTERED"));

        UUID pkg = createPackage(owner, video);
        mvc.perform(get(PACKAGES).session(owner)).andExpect(status().isOk())
            .andExpect(jsonPath("$[0].packageId").value(pkg.toString()));
        mvc.perform(put(PACKAGES + "/" + pkg).session(owner).header(HEADER, "1")
            .contentType("application/json").content(packageBody("Updated package", video)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.title").value("Updated package"));
        mvc.perform(patch(PACKAGES + "/" + pkg + "/price").session(owner).header(HEADER, "1")
            .contentType("application/json").content("{\"priceKrw\":6500}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.priceKrw").value(6500));
        mvc.perform(multipart(PACKAGES + "/" + pkg + "/thumbnail").file(thumbnail())
            .session(owner).header(HEADER, "1")).andExpect(status().isNoContent());
        mvc.perform(post(PACKAGES + "/" + pkg + "/publish").session(owner).header(HEADER, "1"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.publicationStatus").value("PUBLISHED"));
        assertEquals("PACKAGE_ONLY", db.queryForObject(
            "SELECT access_mode FROM reference_videos WHERE reference_id = ?", String.class, video));
        mvc.perform(put(PRODUCTS + video).session(owner).header(HEADER, "1")
            .contentType("application/json").content("{\"saleActive\":true}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.message").value("패키지 구성 영상은 단일 영상 상품으로 판매할 수 없습니다."));
        mvc.perform(post(PACKAGES + "/" + pkg + "/archive").session(owner).header(HEADER, "1"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.publicationStatus").value("ARCHIVED"));
        mvc.perform(delete(PACKAGES + "/" + pkg).session(owner).header(HEADER, "1")).andExpect(status().isNoContent());

        mvc.perform(put(PRODUCTS + video).session(owner).header(HEADER, "1")
            .contentType("application/json").content("{\"saleActive\":true}"))
            .andExpect(status().isConflict());
        assertEquals("PACKAGE_ONLY", db.queryForObject(
            "SELECT access_mode FROM reference_videos WHERE reference_id = ?", String.class, video));
        assertEquals(0, db.queryForObject(
            "SELECT count(*) FROM product_videos WHERE reference_id = ?", Integer.class, video));

        UUID unused = reference(user);
        mvc.perform(delete(REFERENCES + "/" + unused).session(owner).header(HEADER, "1")
            .param("expertId", user.toString())).andExpect(status().isNoContent());
        assertEquals(0, db.queryForObject(
            "SELECT count(*) FROM reference_videos WHERE reference_id = ?", Integer.class, unused));

        UUID standalone = reference(user);
        db.update("UPDATE reference_videos SET price_krw=5500, access_mode='INDIVIDUAL', publication_status='PUBLISHED' WHERE reference_id=?", standalone);
        var sale = mvc.perform(put(PRODUCTS + standalone).session(owner).header(HEADER, "1")
            .contentType("application/json").content("{\"saleActive\":true}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("ACTIVE"))
            .andReturn().getResponse().getContentAsString();
        UUID product = jsonId(sale, "productId");
        var bought = mvc.perform(post("/api/purchases").session(session(other)).header(HEADER, "1")
            .contentType("application/json").content("{\"productId\":\"" + product + "\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        UUID purchase = jsonId(bought, "purchaseId");
        mvc.perform(get("/api/experts/me/sales").session(owner))
            .andExpect(status().isOk()).andExpect(jsonPath("$[0].purchaseId").value(purchase.toString()));
        mvc.perform(delete(REFERENCES + "/" + standalone).session(owner).header(HEADER, "1")
            .param("expertId", user.toString())).andExpect(status().isConflict());
        mvc.perform(put(PRODUCTS + standalone).session(owner).header(HEADER, "1")
            .contentType("application/json").content("{\"saleActive\":false}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.productId").value(product.toString()));
        assertEquals("COMPLETED", db.queryForObject(
            "SELECT status FROM purchases WHERE purchase_id = ?", String.class, purchase));

        db.update("UPDATE members SET qualification_status='REVOKED', qualification_updated_at=now() WHERE member_id = ?", user);
        mvc.perform(get("/api/experts/me/sales").session(owner))
            .andExpect(status().isOk()).andExpect(jsonPath("$[0].purchaseId").value(purchase.toString()));
    }

    @Test
    void qualificationKeepsOwnershipAndExistingAdministratorExceptions() throws Exception {
        approve(submit(user));
        approve(submit(other));
        UUID foreign = reference(other);
        UUID pkg = createPackage(session(other), foreign);
        var applicant = session(user);

        mvc.perform(get(REFERENCES).session(applicant).param("expertId", other.toString()))
            .andExpect(status().isForbidden());
        mvc.perform(patch(REFERENCES + "/" + foreign).session(applicant).header(HEADER, "1")
            .param("expertId", user.toString()).contentType("application/json").content("{}"))
            .andExpect(status().isForbidden());
        mvc.perform(delete(REFERENCES + "/" + foreign).session(applicant).header(HEADER, "1")
            .param("expertId", user.toString())).andExpect(status().isForbidden());
        mvc.perform(multipart(REFERENCES + "/" + foreign + "/thumbnail").file(thumbnail())
            .session(applicant).header(HEADER, "1")).andExpect(status().isForbidden());
        mvc.perform(post(PACKAGES).session(applicant).header(HEADER, "1")
            .contentType("application/json").content(packageBody("Foreign video", foreign)))
            .andExpect(status().isForbidden());
        mvc.perform(put(PACKAGES + "/" + pkg).session(applicant).header(HEADER, "1")
            .contentType("application/json").content(packageBody("Foreign package", foreign)))
            .andExpect(status().isForbidden());
        mvc.perform(multipart(PACKAGES + "/" + pkg + "/thumbnail").file(thumbnail())
            .session(applicant).header(HEADER, "1")).andExpect(status().isForbidden());
        mvc.perform(put(PRODUCTS + foreign).session(applicant).header(HEADER, "1")
            .contentType("application/json").content("{\"saleActive\":true}"))
            .andExpect(status().isForbidden());

        var administrator = session(admin);
        mvc.perform(get(ADMIN).session(administrator)).andExpect(status().isOk());
        mvc.perform(get(PACKAGES).session(administrator)).andExpect(status().isOk());
        db.update("""
            UPDATE members SET qualification_status='ACTIVE', qualification_source='LEGACY_ROLE',
                qualification_application_status='APPROVED', qualification_granted_at=now(),
                qualification_updated_at=now() WHERE member_id=?
            """, admin);
        mvc.perform(multipart(REFERENCES + "/" + foreign + "/thumbnail").file(thumbnail())
            .session(administrator).header(HEADER, "1")).andExpect(status().isNoContent());
        mvc.perform(patch(PACKAGES + "/" + pkg + "/price").session(administrator).header(HEADER, "1")
            .contentType("application/json").content("{\"priceKrw\":9000}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.expertId").value(other.toString()));
        mvc.perform(get(PRODUCTS + foreign).session(administrator)).andExpect(status().isForbidden());
        mvc.perform(get(PRODUCTS + reference(admin)).session(administrator)).andExpect(status().isOk());
        db.update("UPDATE members SET qualification_status='REVOKED', qualification_updated_at=now() WHERE member_id = ?", admin);
        mvc.perform(get(PACKAGES).session(administrator)).andExpect(status().isOk());
        mvc.perform(get(ADMIN).session(administrator)).andExpect(status().isOk());
    }

    @Test
    void existingExpertRoleDoesNotGrantActivityWithoutActiveQualification() throws Exception {
        UUID legacy = UUID.randomUUID();
        member(legacy, "EXPERT");
        var account = session(legacy);
        mvc.perform(get(APPLICATIONS + "/me").session(account)).andExpect(status().isOk())
            .andExpect(jsonPath("$.qualificationStatus").value("NONE"));
        assertEquals(0, qualificationCount(legacy));
        mvc.perform(get(PACKAGES).session(account)).andExpect(status().isForbidden());
        db.update("""
            UPDATE members SET qualification_status='ACTIVE', qualification_source='LEGACY_ROLE',
                qualification_application_status='APPROVED', qualification_granted_at=now(),
                qualification_updated_at=now() WHERE member_id=?
            """, legacy);
        mvc.perform(get(PACKAGES).session(account)).andExpect(status().isOk());
        db.update("UPDATE members SET qualification_status='REVOKED', qualification_updated_at=now() WHERE member_id = ?", legacy);
        mvc.perform(get(APPLICATIONS + "/me").session(account)).andExpect(status().isOk())
            .andExpect(jsonPath("$.qualificationStatus").value("REVOKED"));
        mvc.perform(get(PACKAGES).session(account)).andExpect(status().isForbidden());
        mvc.perform(put(PRODUCTS + reference(legacy)).session(account).header(HEADER, "1")
            .contentType("application/json").content("{\"saleActive\":true}")).andExpect(status().isForbidden());
        mvc.perform(get(ADMIN).session(account)).andExpect(status().isForbidden());
    }

    @Test
    void actualAdminRevocationEndpointMaintainsAuditAndAuthorization() throws Exception {
        UUID applicationId = submit(user);
        approve(applicationId);
        String endpoint = "/api/admin/expert-qualifications/" + user + "/revoke";
        mvc.perform(post(endpoint).header(HEADER, "1")
            .contentType("application/json").content("{\"reason\":\"test reason\"}"))
            .andExpect(status().isUnauthorized());
        mvc.perform(post(endpoint).session(session(other)).header(HEADER, "1")
            .contentType("application/json").content("{\"reason\":\"test reason\"}"))
            .andExpect(status().isForbidden());
        mvc.perform(post(endpoint).session(session(admin)).header(HEADER, "1")
            .contentType("application/json").content("{\"reason\":\"test reason\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REVOKED"));
        mvc.perform(post(endpoint).session(session(admin)).header(HEADER, "1")
            .contentType("application/json").content("{\"reason\":\"test reason\"}"))
            .andExpect(status().isOk());
        assertEquals(1, db.queryForObject(
            "SELECT count(*) FROM expert_qualification_events WHERE member_id = ?", Integer.class, user));
    }
    private void approve(UUID applicationId) throws Exception {
        mvc.perform(post(ADMIN + "/" + applicationId + "/approve").session(session(admin)).header(HEADER, "1"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPROVED"));
    }

    private UUID createPackage(MockHttpSession owner, UUID video) throws Exception {
        var response = mvc.perform(post(PACKAGES).session(owner).header(HEADER, "1")
            .contentType("application/json").content(packageBody("My package", video)))
            .andExpect(status().isCreated()).andReturn();
        return jsonId(response.getResponse().getContentAsString(), "packageId");
    }

    private static String packageBody(String title, UUID video) {
        return """
            {"title":"%s","priceKrw":7000,"referenceIds":["%s"]}
            """.formatted(title, video);
    }

    private UUID reference(UUID owner) {
        UUID video = UUID.randomUUID();
        db.update("""
            INSERT INTO reference_videos(reference_id, expert_id, exercise_id, title,
                original_file_name, duration_seconds, processing_status)
            VALUES (?, ?, 'PLANK', 'Ownership fixture', 'test.mp4', 10, 'READY')
            """, video, owner);
        return video;
    }

    private static MockMultipartFile thumbnail() throws Exception {
        var contents = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(24, 24, BufferedImage.TYPE_INT_RGB), "png", contents);
        return new MockMultipartFile("thumbnail", "cover.png", "image/png", contents.toByteArray());
    }

    private static UUID jsonId(String response, String field) {
        return UUID.fromString(JsonMapper.builder().build().readTree(response).path(field).asText());
    }

    private UUID submit(UUID memberId) throws Exception {
        var response = mvc.perform(post(APPLICATIONS).header(HEADER, "1").session(session(memberId))
            .contentType("application/json").content("{\"memberId\":\"" + admin + "\"}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("PENDING")).andReturn();
        return jsonId(response.getResponse().getContentAsString(), "applicationId");
    }

    private void member(UUID id, String role) {
        db.update("INSERT INTO members(member_id, email, password_hash, role) VALUES (?, ?, ?, ?)",
            id, id + "@example.invalid", "fixture-only", role);
    }

    private String statusOf(UUID id) {
        return db.queryForObject("SELECT status FROM expert_applications WHERE application_id = ?", String.class, id);
    }

    private int qualificationCount(UUID id) {
        return db.queryForObject("SELECT count(*) FROM members WHERE member_id = ? AND qualification_status IS NOT NULL", Integer.class, id);
    }

    private static MockHttpSession session(UUID id) {
        var session = new MockHttpSession();
        session.setAttribute(CurrentMember.SESSION_MEMBER_ID, id);
        session.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 0L);
        return session;
    }
}
