package com.motionbook.auth;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import javax.imageio.ImageIO;
import com.motionbook.VideoFiles;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.WebApplicationContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@EnabledIfEnvironmentVariable(named = "MOTIONBOOK_PUBLIC_EXPERT_PG_TEST", matches = "true")
class ExpertPublicProfilePostgresTest {
    private static final String LIST = "/api/experts";
    private static final String OWN = LIST + "/me/profile";
    private static final String HEADER = "X-MotionBook-Auth";
    private static final String PROFILE = """
        {"specialties":["근력 운동"],"experienceSummary":"지도 경력","bio":"공개 소개",
         "coachingPhilosophy":"기초부터 지도", "credentials":[{"name":"지도 자격","issuer":"발급기관"}]}
        """;
    private static final Path STORAGE = Path.of("target/public-expert-" + UUID.randomUUID()).toAbsolutePath();

    @DynamicPropertySource
    static void isolatedDatabase(DynamicPropertyRegistry properties) {
        String jdbc = System.getenv("MOTIONBOOK_PUBLIC_EXPERT_DB_URL");
        assertNotNull(jdbc);
        assertTrue(jdbc.matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/motionbook_expert_public_profile_test"));
        properties.add("spring.datasource.url", () -> jdbc);
        properties.add("motionbook.upload-dir", STORAGE::toString);
        properties.add("motionbook.data-dir", () -> STORAGE.resolve("data").toString());
    }

    @Autowired JdbcTemplate db;
    @Autowired WebApplicationContext context;
    @Autowired PlatformTransactionManager transactions;
    @MockitoBean VideoFiles files;
    @TempDir Path temp;

    private MockMvc mvc;
    private UUID owner;
    private UUID other;
    private UUID admin;
    private String nickname;

    @BeforeEach
    void setUp() {
        assertEquals("motionbook_expert_public_profile_test", db.queryForObject("SELECT current_database()", String.class));
        assertEquals(1, db.queryForObject("""
            SELECT count(*) FROM flyway_schema_history WHERE version='38' AND success
            """, Integer.class));
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
        nickname = "검증-" + UUID.randomUUID().toString().substring(0, 12);
        owner = createMember("USER", nickname);
        other = createMember("USER", "다른 회원");
        admin = createMember("ADMIN", "운영자");
    }

    @Test
    void registrationStartsPrivateAndPublicProjectionDoesNotExposeAccountData() throws Exception {
        grant(owner);
        mvc.perform(get(OWN)).andExpect(status().isUnauthorized());
        mvc.perform(put(OWN).session(session(owner)).contentType("application/json").content(PROFILE))
            .andExpect(status().isForbidden());
        mvc.perform(get(OWN).session(session(owner))).andExpect(status().isOk())
            .andExpect(jsonPath("$.profile").isEmpty()).andExpect(jsonPath("$.canEdit").value(true));
        save(owner, PROFILE).andExpect(status().isOk()).andExpect(jsonPath("$.profile.published").value(false))
            .andExpect(jsonPath("$.profile.showProfileImage").doesNotExist());
        mvc.perform(get(LIST + "/" + owner)).andExpect(status().isNotFound());
        mvc.perform(get(LIST).param("q", nickname)).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(get(OWN).session(session(other))).andExpect(jsonPath("$.profile").isEmpty());

        publish(owner).andExpect(status().isOk()).andExpect(jsonPath("$.profile.published").value(true));
        mvc.perform(get(LIST).param("q", nickname).param("size", "1")).andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].expertId").value(owner.toString()))
            .andExpect(jsonPath("$.items[0].displayName").value(nickname))
            .andExpect(jsonPath("$.hasMore").value(false));
        mvc.perform(get(LIST).param("q", "%")).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(get(LIST + "/" + owner)).andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(jsonPath("$.credentials[0].name").value("지도 자격"))
            .andExpect(jsonPath("$.coachingPhilosophy").value("기초부터 지도"))
            .andExpect(jsonPath("$.profileImageKey").doesNotExist())
            .andExpect(jsonPath("$.email").doesNotExist())
            .andExpect(jsonPath("$.reviewedBy").doesNotExist());
        save(owner, PROFILE).andExpect(jsonPath("$.profile.published").value(false));
        mvc.perform(get(LIST + "/" + owner)).andExpect(status().isNotFound());
    }

    @ParameterizedTest
    @ValueSource(strings = {"USER", "EXPERT", "ADMIN"})
    void activityRequiresActiveQualificationForEveryRole(String role) throws Exception {
        UUID member = createMember(role, nickname + "-역할");
        save(member, PROFILE).andExpect(status().isForbidden());
        grant(member);
        publish(member).andExpect(status().isOk());
        revoke(member).andExpect(status().isOk());
        save(member, PROFILE).andExpect(status().isForbidden());
        mvc.perform(get(OWN).session(session(member))).andExpect(status().isOk())
            .andExpect(jsonPath("$.canEdit").value(false)).andExpect(jsonPath("$.profile.bio").value("공개 소개"));
    }

    @Test
    void profileValidatesNicknameAndCredentialFields() throws Exception {
        UUID unnamed = createMember("USER", null);
        grant(unnamed);
        save(unnamed, PROFILE).andExpect(status().isOk());
        publish(unnamed).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("NICKNAME_REQUIRED"));
        save(unnamed, """
            {"credentials":[{"name":"자격"}]}
            """).andExpect(status().isOk())
            .andExpect(jsonPath("$.profile.credentials[0].name").value("자격"))
            .andExpect(jsonPath("$.profile.credentials[0].issuer").value(""));
        save(unnamed, """
            {"credentials":[{"name":""}]}
            """).andExpect(status().isBadRequest());
        save(unnamed, """
            {"specialties":["근력","재활","체형","유산소"]}
            """).andExpect(status().isBadRequest());
    }

    @Test
    void omittedCredentialFieldPreservesPreviouslyStoredValues() throws Exception {
        grant(owner);
        save(owner, PROFILE).andExpect(status().isOk())
            .andExpect(jsonPath("$.profile.credentials[0].name").value("지도 자격"));
        save(owner, """
            {"specialties":["근력 운동"],"experienceSummary":"업데이트 경력","bio":"업데이트 소개",
             "coachingPhilosophy":"업데이트 지도"}
            """).andExpect(status().isOk())
            .andExpect(jsonPath("$.profile.credentials[0].name").value("지도 자격"))
            .andExpect(jsonPath("$.profile.credentials[0].issuer").value("발급기관"));
    }
    @Test
    void photoFollowsPublishedProfileAndStopsAfterActualRevocation() throws Exception {
        grant(owner);
        var png = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(32, 32, BufferedImage.TYPE_INT_RGB), "png", png);
        mvc.perform(multipart(HttpMethod.PUT, "/api/auth/me/profile-image")
            .file(new MockMultipartFile("image", "photo.png", "image/png", png.toByteArray()))
            .session(session(owner)).header(HEADER, "1")).andExpect(status().isOk());

        String path = LIST + "/" + owner + "/profile-image";
        save(owner, PROFILE).andExpect(status().isOk());
        mvc.perform(get(path)).andExpect(status().isNotFound());
        publish(owner).andExpect(status().isOk());
        mvc.perform(get(LIST + "/" + owner)).andExpect(jsonPath("$.profileImageUrl").value(path));
        mvc.perform(get(path)).andExpect(status().isOk()).andExpect(content().contentType("image/jpeg"))
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(header().string("X-Content-Type-Options", "nosniff"));

        revoke(owner).andExpect(status().isOk());
        mvc.perform(get(LIST).param("q", nickname)).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(get(LIST + "/" + owner)).andExpect(status().isNotFound());
        mvc.perform(get(path)).andExpect(status().isNotFound()).andExpect(header().string("Cache-Control", "no-store"));
        // Simulate a later eligibility change without implementing a reapproval endpoint.
        db.update("UPDATE members SET qualification_status='ACTIVE', qualification_application_status='APPROVED', qualification_updated_at=now() WHERE member_id=?", owner);
        mvc.perform(get(path)).andExpect(status().isNotFound());
        mvc.perform(get(OWN).session(session(owner))).andExpect(jsonPath("$.profile.published").value(false));
        publish(owner).andExpect(status().isOk());
        mvc.perform(get(path)).andExpect(status().isOk());
    }

    @Test
    void revocationPreservesBuyerAccessAndV18PackageOnlyListing() throws Exception {
        grant(owner);
        publish(owner).andExpect(status().isOk());
        UUID standalone = addVideo("INDIVIDUAL", 5000);
        UUID bundleVideo = addVideo("PACKAGE_ONLY", 0);
        UUID item = UUID.randomUUID(), bundle = UUID.randomUUID();
        db.update("INSERT INTO products(product_id,sale_active) VALUES (?,true),(?,true)", item, bundle);
        db.update("UPDATE products SET expert_id=?,title='번들',price_krw=9000,description='',publication_status='PUBLISHED',package_created_at=now(),package_updated_at=now() WHERE product_id=?",
            owner, bundle);
        db.update("INSERT INTO product_videos(product_id,reference_id,sort_order) VALUES (?,?,NULL),(?,?,0)", item, standalone, bundle, bundleVideo);
        UUID purchase = UUID.randomUUID();
        db.update("INSERT INTO purchases(purchase_id,member_id,product_id,amount_krw,status) VALUES (?,?,?,?, 'COMPLETED'), (?,?,?,?, 'COMPLETED')",
            purchase, other, item, 5000, UUID.randomUUID(), other, bundle, 9000);
        mvc.perform(get("/api/references").param("expertId", owner.toString())).andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].referenceId").value(standalone.toString()));
        mvc.perform(get("/api/catalog/packages").param("expertId", owner.toString()))
            .andExpect(jsonPath("$[0].packageId").value(bundle.toString()));
        var clip = Files.write(temp.resolve("purchased.mp4"), new byte[] {1, 2, 3});
        when(files.find(standalone, "references")).thenReturn(clip);
        when(files.find(bundleVideo, "references")).thenReturn(clip);

        revoke(owner).andExpect(status().isOk());
        var buyer = session(other);
        mvc.perform(get("/api/references/" + standalone + "/access").session(buyer))
            .andExpect(jsonPath("$.accessible").value(true));
        mvc.perform(get("/api/references/" + standalone + "/video").session(buyer)).andExpect(status().isOk());
        mvc.perform(get("/api/packages/" + bundle + "/videos/" + bundleVideo + "/stream").session(buyer))
            .andExpect(status().isOk());
        mvc.perform(post("/api/purchases/" + purchase + "/refund").session(buyer).header(HEADER, "1")
            .contentType("application/json").content("{\"refundReason\":\"ACCIDENTAL_PURCHASE\"}"))
            .andExpect(status().isOk());
        mvc.perform(get("/api/references/" + standalone + "/access").session(buyer))
            .andExpect(jsonPath("$.accessible").value(false));
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void profileWriteAndRevocationWaitOnTheSameQualificationRow(boolean publishFirst) throws Exception {
        grant(owner);
        var tx = new TransactionTemplate(transactions);
        var firstDone = new CompletableFuture<Integer>();
        var waiting = new CompletableFuture<Integer>();
        var release = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var first = pool.submit(() -> tx.executeWithoutResult(status -> {
                assertDoesNotThrow(() -> (publishFirst ? publish(owner) : revoke(owner))
                    .andExpect(status().isOk()));
                firstDone.complete(backendPid());
                assertDoesNotThrow(() -> assertTrue(release.await(15, TimeUnit.SECONDS)));
            }));
            int holder = firstDone.get(15, TimeUnit.SECONDS);
            var second = pool.submit(() -> tx.executeWithoutResult(status -> {
                waiting.complete(backendPid());
                assertDoesNotThrow(() -> {
                    if (publishFirst) revoke(owner).andExpect(status().isOk());
                    else {
                        publish(owner).andExpect(status().isForbidden());
                        status.setRollbackOnly();
                    }
                });
            }));
            int waiter = waiting.get(15, TimeUnit.SECONDS);
            awaitBlock(holder, waiter);
            release.countDown();
            first.get(15, TimeUnit.SECONDS);
            second.get(15, TimeUnit.SECONDS);
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
        mvc.perform(get(LIST + "/" + owner)).andExpect(status().isNotFound());
        assertEquals(publishFirst ? 1 : 0, db.queryForObject(
            "SELECT count(*) FROM members WHERE member_id = ? AND profile_published_at IS NOT NULL", Integer.class, owner));
    }

    private void awaitBlock(int holder, int waiter) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            if (Boolean.TRUE.equals(db.queryForObject("SELECT ? = ANY(pg_blocking_pids(?))", Boolean.class, holder, waiter))) return;
            Thread.sleep(35);
        }
        fail("Expected a PostgreSQL qualification row lock wait");
    }

    private int backendPid() {
        return db.queryForObject("SELECT pg_backend_pid()", Integer.class);
    }

    private ResultActions publish(UUID id) throws Exception {
        return save(id, "{\"published\":true," + PROFILE.substring(1));
    }

    private ResultActions save(UUID id, String body) throws Exception {
        return mvc.perform(put(OWN).session(session(id)).header(HEADER, "1").contentType("application/json").content(body));
    }

    private ResultActions revoke(UUID id) throws Exception {
        return mvc.perform(post("/api/admin/expert-qualifications/" + id + "/revoke")
            .session(session(admin)).header(HEADER, "1").contentType("application/json").content("{\"reason\":\"검증\"}"));
    }

    private UUID createMember(String role, String name) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO members(member_id,email,password_hash,role,nickname) VALUES (?,?,?,?,?)",
            id, id + "@example.invalid", "fixture-only", role, name);
        return id;
    }

    private void grant(UUID member) {
        db.update("UPDATE members SET qualification_status='ACTIVE', qualification_source='LEGACY_ROLE', qualification_application_status='APPROVED', qualification_granted_at=now(), qualification_updated_at=now() WHERE member_id=?", member);
    }

    private UUID addVideo(String mode, int price) {
        UUID id = UUID.randomUUID();
        db.update("""
            INSERT INTO reference_videos(reference_id,expert_id,exercise_id,title,price_krw,processing_status,
                original_file_name,duration_seconds,publication_status,access_mode)
            VALUES (?,?,'PLANK','Fixture',?,'READY','fixture.mp4',10,'PUBLISHED',?)
            """, id, owner, price, mode);
        return id;
    }

    private static MockHttpSession session(UUID id) {
        var session = new MockHttpSession();
        session.setAttribute(CurrentMember.SESSION_MEMBER_ID, id);
        session.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 0L);
        return session;
    }
}
