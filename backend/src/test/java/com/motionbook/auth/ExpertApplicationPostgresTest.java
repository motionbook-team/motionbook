package com.motionbook.auth;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@EnabledIfEnvironmentVariable(named = "MOTIONBOOK_EXPERT_APPLICATION_PG_TEST", matches = "true")
@SpringBootTest(properties = {
    "motionbook.upload-dir=target/expert-application-test/uploads",
    "motionbook.data-dir=target/expert-application-test/data"
})
class ExpertApplicationPostgresTest {
    private static final String APPLICATIONS = "/api/expert-applications";
    private static final String ADMIN = "/api/admin/expert-applications";
    private static final String HEADER = "X-MotionBook-Auth";

    @DynamicPropertySource
    static void restrictDatabase(DynamicPropertyRegistry properties) {
        String url = System.getenv("MOTIONBOOK_DB_URL");
        assertNotNull(url);
        assertTrue(url.matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/motionbook_expert_application_test"));
        properties.add("spring.datasource.url", () -> url);
    }

    @Autowired JdbcTemplate db;
    @Autowired WebApplicationContext context;

    private final UUID user = UUID.randomUUID(), other = UUID.randomUUID(), admin = UUID.randomUUID();
    private MockMvc mvc;

    @BeforeEach
    void createMembers() {
        assertEquals("motionbook_expert_application_test", db.queryForObject("SELECT current_database()", String.class));
        assertEquals("1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16", db.queryForObject("""
            SELECT string_agg(version, ',' ORDER BY installed_rank)
            FROM flyway_schema_history WHERE success AND version IS NOT NULL
            """, String.class));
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
            SELECT count(*) FROM expert_qualifications
            WHERE member_id = ? AND application_id = ? AND status = 'ACTIVE' AND source = 'ADMIN_APPROVAL'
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
        UUID id = submit(user);
        mvc.perform(post(APPLICATIONS).session(session(user)).header(HEADER, "1"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("APPLICATION_PENDING"));
        mvc.perform(post(ADMIN + "/" + id + "/reject").session(session(admin)).header(HEADER, "1"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REJECTED"));
        assertEquals(0, qualificationCount(user));
        mvc.perform(post(APPLICATIONS).session(session(user)).header(HEADER, "1"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("REAPPLICATION_POLICY_PENDING"));
        mvc.perform(get(APPLICATIONS + "/me/history").session(session(user))).andExpect(status().isOk())
            .andExpect(jsonPath("$.items.length()").value(1))
            .andExpect(jsonPath("$.items[0].status").value("REJECTED"));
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
            INSERT INTO expert_qualifications(member_id, status, source)
            VALUES (?, 'REVOKED', 'LEGACY_ROLE')
            """, user);
        mvc.perform(post(ADMIN + "/" + id + "/approve").session(session(admin)).header(HEADER, "1"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("QUALIFICATION_EXISTS"));
        assertEquals("PENDING", statusOf(id));
        assertNull(db.queryForObject("SELECT reviewed_by FROM expert_applications WHERE application_id = ?", UUID.class, id));
        assertNull(db.queryForObject("SELECT reviewed_at FROM expert_applications WHERE application_id = ?",
            java.time.OffsetDateTime.class, id));
        assertEquals("REVOKED", db.queryForObject(
            "SELECT status FROM expert_qualifications WHERE member_id = ?", String.class, user));
    }

    @Test
    void legacyExpertAndExistingVideoPackagePurchaseRemainIntact() throws Exception {
        UUID legacy = UUID.randomUUID(), video = UUID.randomUUID(), pkg = UUID.randomUUID(), purchase = UUID.randomUUID();
        member(legacy, "EXPERT");
        db.update("""
            INSERT INTO reference_videos(reference_id, expert_id, exercise_id, title, original_file_name, duration_seconds)
            VALUES (?, ?, 'PLANK', 'Expert application fixture', 'sample.mp4', 10)
            """, video, legacy);
        db.update("INSERT INTO products(product_id) VALUES (?)", pkg);
        db.update("INSERT INTO video_packages(package_id, expert_id, title, price_krw) VALUES (?, ?, 'Existing', 5000)",
            pkg, legacy);
        db.update("INSERT INTO video_package_items(package_id, reference_id, sort_order) VALUES (?, ?, 0)", pkg, video);
        db.update("INSERT INTO product_videos(product_id, reference_id) VALUES (?, ?)", pkg, video);
        db.update("""
            INSERT INTO purchases(purchase_id, member_id, product_id, amount_krw, status)
            VALUES (?, ?, ?, 5000, 'COMPLETED')
            """, purchase, user, pkg);
        mvc.perform(get(APPLICATIONS + "/me").session(session(legacy))).andExpect(status().isOk())
            .andExpect(jsonPath("$.qualificationStatus").value("UNKNOWN"));
        mvc.perform(get("/api/auth/account/expert").session(session(legacy))).andExpect(status().isOk());
        UUID id = submit(user);
        mvc.perform(post(ADMIN + "/" + id + "/approve").session(session(admin)).header(HEADER, "1"))
            .andExpect(status().isOk());
        mvc.perform(get("/api/auth/account/expert").session(session(user))).andExpect(status().isForbidden());
        assertEquals(0, qualificationCount(legacy));
        assertEquals(legacy, db.queryForObject("SELECT expert_id FROM reference_videos WHERE reference_id = ?", UUID.class, video));
        assertEquals(legacy, db.queryForObject("SELECT expert_id FROM video_packages WHERE package_id = ?", UUID.class, pkg));
        assertEquals(user, db.queryForObject("SELECT member_id FROM purchases WHERE purchase_id = ?", UUID.class, purchase));
        assertEquals("COMPLETED", db.queryForObject("SELECT status FROM purchases WHERE purchase_id = ?", String.class, purchase));
    }

    private UUID submit(UUID memberId) throws Exception {
        var response = mvc.perform(post(APPLICATIONS).header(HEADER, "1").session(session(memberId))
            .contentType("application/json").content("{\"memberId\":\"" + admin + "\"}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("PENDING")).andReturn();
        return UUID.fromString(JsonMapper.builder().build().readTree(response.getResponse().getContentAsString())
            .path("applicationId").asText());
    }

    private void member(UUID id, String role) {
        db.update("INSERT INTO members(member_id, email, password_hash, role) VALUES (?, ?, ?, ?)",
            id, id + "@example.invalid", "fixture-only", role);
    }

    private String statusOf(UUID id) {
        return db.queryForObject("SELECT status FROM expert_applications WHERE application_id = ?", String.class, id);
    }

    private int qualificationCount(UUID id) {
        return db.queryForObject("SELECT count(*) FROM expert_qualifications WHERE member_id = ?", Integer.class, id);
    }

    private static MockHttpSession session(UUID id) {
        var session = new MockHttpSession();
        session.setAttribute(CurrentMember.SESSION_MEMBER_ID, id);
        return session;
    }
}
