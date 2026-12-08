package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;

import com.motionbook.auth.ExpertQualificationService;
import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;

@EnabledIfEnvironmentVariable(named = "MOTIONBOOK_REGISTRATION_PG_TEST", matches = "true")
class ReferenceRegistrationRealRevocationPostgresTest {
    private static JdbcTemplate db;
    private static TransactionTemplate tx;
    private static ReferenceRegistrationService registration;
    private static ExpertQualificationService revocation;
    private static UUID expert;
    private static UUID admin;

    @BeforeAll
    static void setup() {
        String url = System.getenv("MOTIONBOOK_REGISTRATION_PG_TEST_URL");
        assertEquals("jdbc:postgresql://127.0.0.1:55664/motionbook_registration_race_test", url);
        var source = new DriverManagerDataSource(url, System.getenv("MOTIONBOOK_DB_USER"), System.getenv("MOTIONBOOK_DB_PASSWORD"));
        db = new JdbcTemplate(source);
        tx = new TransactionTemplate(new DataSourceTransactionManager(source));
        db.execute("""
            CREATE TABLE members (
                member_id UUID PRIMARY KEY,
                qualification_status VARCHAR(16),
                qualification_source VARCHAR(16),
                qualification_application_id UUID,
                qualification_application_status VARCHAR(16),
                qualification_granted_at TIMESTAMPTZ,
                qualification_updated_at TIMESTAMPTZ
            )
            """);
        db.execute("""
            CREATE TABLE expert_qualification_events (
                event_id UUID PRIMARY KEY, member_id UUID NOT NULL REFERENCES members(member_id),
                actor_member_id UUID NOT NULL REFERENCES members(member_id),
                event_type VARCHAR(24) NOT NULL, from_status VARCHAR(16) NOT NULL,
                to_status VARCHAR(16) NOT NULL, reason VARCHAR(500) NOT NULL,
                change_source VARCHAR(24) NOT NULL, occurred_at TIMESTAMPTZ NOT NULL
            )
            """);
        db.execute("""
            CREATE TABLE reference_videos (
                reference_id UUID PRIMARY KEY, expert_id UUID NOT NULL, exercise_id VARCHAR(100),
                title VARCHAR(255) NOT NULL, price_krw INTEGER NOT NULL,
                processing_status VARCHAR(20) NOT NULL, hidden BOOLEAN NOT NULL DEFAULT FALSE,
                original_file_name VARCHAR(255) NOT NULL, duration_seconds DOUBLE PRECISION NOT NULL,
                pose_error TEXT, description VARCHAR(2000), key_points VARCHAR(1000),
                filming_guide VARCHAR(1000), difficulty VARCHAR(40), filming_direction VARCHAR(40),
                access_mode VARCHAR(16) DEFAULT 'FREE', publication_status VARCHAR(16) DEFAULT 'PUBLISHED',
                created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now(),
                classification_raw_exercise_name VARCHAR(80),
                classification_review_status VARCHAR(24),
                classification_version INTEGER,
                classification_created_at TIMESTAMPTZ,
                classification_updated_at TIMESTAMPTZ,
                classification_ai_status VARCHAR(24)
            )
            """);
        var catalog = new VideoCatalog(db, "unused-race-test-data");
        registration = new ReferenceRegistrationService(db, catalog,
            new ReferenceClassificationService(db, catalog), org.mockito.Mockito.mock(CommerceService.class));
        revocation = new ExpertQualificationService(db);
    }

    @AfterAll
    static void cleanup() {
        if (db == null) return;
        db.execute("DROP TABLE IF EXISTS reference_videos");
        db.execute("DROP TABLE IF EXISTS expert_qualification_events");
        db.execute("DROP TABLE IF EXISTS members");
    }

    @BeforeEach
    void seed() {
        expert = UUID.randomUUID();
        admin = UUID.randomUUID();
        db.update("INSERT INTO members(member_id) VALUES (?), (?)", expert, admin);
        db.update("""
            UPDATE members SET qualification_status='ACTIVE', qualification_source='LEGACY_ROLE',
                qualification_application_status='APPROVED', qualification_granted_at=now(),
                qualification_updated_at=now() WHERE member_id=?
            """, expert);
    }

    @AfterEach
    void clear() {
        db.update("DELETE FROM reference_videos");
        db.update("DELETE FROM expert_qualification_events");
        db.update("""
            UPDATE members SET qualification_status=NULL, qualification_source=NULL,
                qualification_application_id=NULL, qualification_application_status=NULL,
                qualification_granted_at=NULL, qualification_updated_at=NULL
            """);
        db.update("DELETE FROM members");
    }

    private VideoCatalog.ReferenceVideo video() {
        return new VideoCatalog.ReferenceVideo(UUID.randomUUID(), expert, null, "Race lesson", 0,
            "PROCESSING", false, "sample.mp4", 10, null, null, null, null, null,
            "SIDE", "FREE", "PUBLISHED");
    }

    private void register(VideoCatalog.ReferenceVideo video) {
        tx.executeWithoutResult(status -> {
            try {
                registration.register(video, "Push up", false);
            } catch (IOException failure) {
                throw new IllegalStateException(failure);
            }
        });
    }

    private void revoke() {
        tx.executeWithoutResult(status -> revocation.revoke(expert, admin, "integrated race test"));
    }

    private static void await(CountDownLatch latch) {
        try {
            assertTrue(latch.await(10, TimeUnit.SECONDS));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }

    @Test
    void realRevokeCommitsFirstAndVideoCannotBeRegistered() throws Exception {
        var video = video();
        var revoked = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var revokeFuture = pool.submit(() -> tx.executeWithoutResult(status -> {
                revocation.revoke(expert, admin, "integrated race test");
                revoked.countDown();
                await(release);
            }));
            assertTrue(revoked.await(10, TimeUnit.SECONDS));
            var registerFuture = pool.submit(() -> register(video));
            Thread.sleep(250);
            assertFalse(registerFuture.isDone(), "Registration must wait for revocation commit");
            release.countDown();
            revokeFuture.get(10, TimeUnit.SECONDS);
            var failure = assertThrows(ExecutionException.class,
                () -> registerFuture.get(10, TimeUnit.SECONDS));
            assertInstanceOf(ApiException.class, failure.getCause());
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
        assertEquals(0, db.queryForObject("SELECT count(*) FROM reference_videos", Integer.class));
        assertEquals("REVOKED", db.queryForObject("SELECT qualification_status FROM members WHERE member_id=?", String.class, expert));
        assertEquals(1, db.queryForObject("SELECT count(*) FROM expert_qualification_events WHERE member_id=?", Integer.class, expert));
    }

    @Test
    void videoCommitsFirstAndRealRevocationAuditsExactlyOnce() throws Exception {
        var video = video();
        var registered = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var registerFuture = pool.submit(() -> tx.executeWithoutResult(status -> {
                try {
                    registration.register(video, "Push up", false);
                } catch (IOException failure) {
                    throw new IllegalStateException(failure);
                }
                registered.countDown();
                await(release);
            }));
            assertTrue(registered.await(10, TimeUnit.SECONDS));
            var revokeFuture = pool.submit(() -> revoke());
            Thread.sleep(250);
            assertFalse(revokeFuture.isDone(), "Revocation must wait for registration commit");
            release.countDown();
            registerFuture.get(10, TimeUnit.SECONDS);
            revokeFuture.get(10, TimeUnit.SECONDS);
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
        assertEquals(1, db.queryForObject("SELECT count(*) FROM reference_videos WHERE reference_id=?", Integer.class, video.referenceId()));
        assertEquals(1, db.queryForObject("SELECT count(*) FROM reference_videos WHERE reference_id=? AND classification_raw_exercise_name IS NOT NULL", Integer.class, video.referenceId()));
        assertEquals("REVOKED", db.queryForObject("SELECT qualification_status FROM members WHERE member_id=?", String.class, expert));
        assertEquals(1, db.queryForObject("SELECT count(*) FROM expert_qualification_events WHERE member_id=?", Integer.class, expert));
        revoke();
        assertEquals(1, db.queryForObject("SELECT count(*) FROM expert_qualification_events WHERE member_id=?", Integer.class, expert));
    }
}
