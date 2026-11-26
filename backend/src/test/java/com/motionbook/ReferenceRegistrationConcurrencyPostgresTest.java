package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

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
class ReferenceRegistrationConcurrencyPostgresTest {
    private static JdbcTemplate db;
    private static TransactionTemplate transactions;
    private static ReferenceRegistrationService registration;
    private static UUID expert;

    @BeforeAll
    static void setup() {
        String url = System.getenv("MOTIONBOOK_REGISTRATION_PG_TEST_URL");
        assertEquals("jdbc:postgresql://127.0.0.1:55499/motionbook_registration_race_test", url);
        var source = new DriverManagerDataSource(url, "motionbook_test", "motionbook_test");
        db = new JdbcTemplate(source);
        assertEquals("motionbook_registration_race_test",
            db.queryForObject("SELECT current_database()", String.class));
        transactions = new TransactionTemplate(new DataSourceTransactionManager(source));
        db.execute("CREATE TABLE expert_qualifications (member_id UUID PRIMARY KEY, status VARCHAR(16) NOT NULL)");
        db.execute("""
            CREATE TABLE reference_videos (
                reference_id UUID PRIMARY KEY, expert_id UUID NOT NULL, exercise_id VARCHAR(100),
                title VARCHAR(255) NOT NULL, price_krw INTEGER NOT NULL,
                processing_status VARCHAR(20) NOT NULL, hidden BOOLEAN NOT NULL DEFAULT FALSE,
                original_file_name VARCHAR(255) NOT NULL, duration_seconds DOUBLE PRECISION NOT NULL,
                pose_error TEXT, description VARCHAR(2000), key_points VARCHAR(1000),
                filming_guide VARCHAR(1000), difficulty VARCHAR(40), filming_direction VARCHAR(40),
                access_mode VARCHAR(16) DEFAULT 'FREE', publication_status VARCHAR(16) DEFAULT 'PUBLISHED',
                created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now()
            )
            """);
        db.execute("""
            CREATE TABLE reference_classifications (
                reference_id UUID PRIMARY KEY REFERENCES reference_videos(reference_id) ON DELETE CASCADE,
                raw_exercise_name VARCHAR(80) NOT NULL
            )
            """);
        registration = new ReferenceRegistrationService(db,
            new VideoCatalog(db, "unused-race-test-data"),
            new ReferenceClassificationService(db, new VideoCatalog(db, "unused-race-test-data")),
            mock(CommerceService.class));
    }

    @AfterAll
    static void cleanup() {
        if (db == null) return;
        db.execute("DROP TABLE IF EXISTS reference_classifications");
        db.execute("DROP TABLE IF EXISTS reference_videos");
        db.execute("DROP TABLE IF EXISTS expert_qualifications");
    }

    @BeforeEach
    void seed() {
        expert = UUID.randomUUID();
        db.update("INSERT INTO expert_qualifications(member_id, status) VALUES (?, 'ACTIVE')", expert);
    }

    @AfterEach
    void clear() {
        db.update("DELETE FROM reference_classifications");
        db.update("DELETE FROM reference_videos");
        db.update("DELETE FROM expert_qualifications");
    }

    private VideoCatalog.ReferenceVideo video() {
        return new VideoCatalog.ReferenceVideo(UUID.randomUUID(), expert, null, "Race lesson", 0,
            "PROCESSING", false, "sample.mp4", 10, null, null, null, null, null,
            "SIDE", "FREE", "PUBLISHED");
    }

    private void register(VideoCatalog.ReferenceVideo video) {
        transactions.executeWithoutResult(status -> {
            try {
                registration.register(video, "Push up", false);
            } catch (IOException error) {
                throw new IllegalStateException(error);
            }
        });
    }

    private static void await(CountDownLatch latch) {
        try {
            assertTrue(latch.await(10, TimeUnit.SECONDS), "Concurrent transaction was not released");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }

    @Test
    void committedRevocationWinsAndRegistrationCannotReturnSuccess() throws Exception {
        var video = video();
        var changed = new CountDownLatch(1);
        var finishRevoke = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var revoke = pool.submit(() -> transactions.executeWithoutResult(status -> {
                db.update("UPDATE expert_qualifications SET status='REVOKED' WHERE member_id=?", expert);
                changed.countDown();
                await(finishRevoke);
            }));
            assertTrue(changed.await(10, TimeUnit.SECONDS));
            var create = pool.submit(() -> register(video));
            Thread.sleep(250);
            assertFalse(create.isDone(), "Registration should wait for pending revocation");
            finishRevoke.countDown();
            revoke.get(10, TimeUnit.SECONDS);
            ExecutionException failure = assertThrows(ExecutionException.class,
                () -> create.get(10, TimeUnit.SECONDS));
            assertInstanceOf(ApiException.class, failure.getCause());
        } finally {
            finishRevoke.countDown();
            pool.shutdownNow();
        }
        assertEquals(0, db.queryForObject(
            "SELECT count(*) FROM reference_videos WHERE reference_id=?", Integer.class, video.referenceId()));
    }

    @Test
    void committedRegistrationWinsBeforeRevocation() throws Exception {
        var video = video();
        var registered = new CountDownLatch(1);
        var finishRegistration = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var create = pool.submit(() -> transactions.executeWithoutResult(status -> {
                try {
                    registration.register(video, "Push up", false);
                } catch (IOException error) {
                    throw new IllegalStateException(error);
                }
                registered.countDown();
                await(finishRegistration);
            }));
            assertTrue(registered.await(10, TimeUnit.SECONDS));
            var revoke = pool.submit(() -> transactions.executeWithoutResult(status ->
                db.update("UPDATE expert_qualifications SET status='REVOKED' WHERE member_id=?", expert)));
            Thread.sleep(250);
            assertFalse(revoke.isDone(), "Revocation should wait for registration commit");
            finishRegistration.countDown();
            create.get(10, TimeUnit.SECONDS);
            revoke.get(10, TimeUnit.SECONDS);
        } finally {
            finishRegistration.countDown();
            pool.shutdownNow();
        }
        assertEquals(1, db.queryForObject(
            "SELECT count(*) FROM reference_videos WHERE reference_id=?", Integer.class, video.referenceId()));
        assertEquals(1, db.queryForObject(
            "SELECT count(*) FROM reference_classifications WHERE reference_id=?",
            Integer.class, video.referenceId()));
        assertEquals("REVOKED", db.queryForObject(
            "SELECT status FROM expert_qualifications WHERE member_id=?", String.class, expert));
    }

    @Test
    void classificationFailureRollsBackVideoInsert() {
        var video = video();
        assertThrows(ApiException.class, () -> transactions.executeWithoutResult(status -> {
            try {
                registration.register(video, " ", false);
            } catch (IOException error) {
                throw new IllegalStateException(error);
            }
        }));
        assertEquals(0, db.queryForObject(
            "SELECT count(*) FROM reference_videos WHERE reference_id=?", Integer.class, video.referenceId()));
    }
}
