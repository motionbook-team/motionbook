package com.motionbook;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.util.Properties;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@EnabledIfEnvironmentVariable(named = "MOTIONBOOK_VIDEO_PG_TEST", matches = "true")
class VideoCatalogPersistencePostgresTest {
    private JdbcTemplate db;
    @TempDir Path tempDir;

    @BeforeEach
    void setUp() {
        String url = System.getenv("MOTIONBOOK_VIDEO_PG_TEST_URL");
        assertNotNull(url);
        assertTrue(url.matches(
            "jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/motionbook_video_catalog_test_[0-9]{8}"
        ), "Use a disposable loopback PostgreSQL database dedicated to VideoCatalog tests.");
        var source = new DriverManagerDataSource(
            url, System.getenv("MOTIONBOOK_DB_USER"), System.getenv("MOTIONBOOK_DB_PASSWORD")
        );
        db = new JdbcTemplate(source);
        String expectedDatabase = url.substring(url.lastIndexOf('/') + 1);
        assertEquals(expectedDatabase, db.queryForObject("SELECT current_database()", String.class));

        db.execute("DROP TABLE IF EXISTS reference_videos");
        db.execute("""
            CREATE TABLE reference_videos (
                reference_id UUID PRIMARY KEY,
                expert_id UUID NOT NULL,
                exercise_id VARCHAR(100),
                title VARCHAR(255) NOT NULL,
                price_krw INTEGER NOT NULL,
                processing_status VARCHAR(20) NOT NULL,
                hidden BOOLEAN NOT NULL DEFAULT FALSE,
                original_file_name VARCHAR(255) NOT NULL,
                duration_seconds DOUBLE PRECISION NOT NULL,
                pose_error TEXT,
                description VARCHAR(2000),
                key_points VARCHAR(1000),
                filming_guide VARCHAR(1000),
                difficulty VARCHAR(40),
                filming_direction VARCHAR(40),
                publication_status VARCHAR(16) NOT NULL DEFAULT 'PUBLISHED',
                access_mode VARCHAR(16) NOT NULL DEFAULT 'FREE'
                    CHECK (access_mode IN ('FREE', 'INDIVIDUAL', 'PACKAGE_ONLY', 'BOTH')),
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
            """);
        db.execute("""
            CREATE TABLE reference_exercises (
                exercise_id VARCHAR(16) PRIMARY KEY,
                name VARCHAR(80) NOT NULL UNIQUE
            )
            """);
        db.execute("""
            CREATE TABLE reference_classifications (
                reference_id UUID PRIMARY KEY REFERENCES reference_videos(reference_id) ON DELETE CASCADE,
                raw_exercise_name VARCHAR(80) NOT NULL,
                family_code VARCHAR(16),
                display_name VARCHAR(80),
                review_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
                ai_status VARCHAR(24) NOT NULL DEFAULT 'NOT_STARTED'
            )
            """);
    }

    @AfterEach
    void tearDown() {
        if (db != null) {
            db.execute("DROP TABLE IF EXISTS reference_classifications");
            db.execute("DROP TABLE IF EXISTS reference_exercises");
            db.execute("DROP TABLE IF EXISTS reference_videos");
        }
    }

    @Test
    void expertUploadPersistsFreeAndPaidAccessModesFromRequestThroughCatalog() throws Exception {
        VideoCatalog catalog = new VideoCatalog(db, tempDir.toString());
        var files = mock(VideoFiles.class);
        when(files.save(any(MultipartFile.class), any(UUID.class), eq("references")))
            .thenAnswer(call -> new VideoFiles.Saved(tempDir.resolve("upload.mp4"), "upload.mp4", 12.5));
        var controller = new ReferenceController(
            catalog, files, mock(PoseAnalysisService.class),
            mock(ReferenceExerciseController.class), mock(ReferenceClassificationService.class)
        );
        var upload = new MockMultipartFile("video", "upload.mp4", "video/mp4", new byte[]{1, 2, 3});
        UUID expert = UUID.randomUUID();

        VideoCatalog.ReferenceVideo free = controller.create(
            upload, expert, null, "Push up", "Free lesson", 0,
            null, null, null, null, "SIDE"
        );
        VideoCatalog.ReferenceVideo paid = controller.create(
            upload, expert, null, "Push up", "Paid lesson", 5900,
            null, null, null, null, "SIDE"
        );

        assertEquals("FREE", free.accessMode());
        assertEquals("INDIVIDUAL", paid.accessMode());
        assertEquals("FREE", accessMode(free.referenceId()));
        assertEquals("INDIVIDUAL", accessMode(paid.referenceId()));
        assertEquals(0, price(free.referenceId()));
        assertEquals(5900, price(paid.referenceId()));
    }

    @Test
    void legacyImportPersistsFreeAndPaidModesAndArchivesImportedFiles() throws Exception {
        Path legacyFolder = tempDir.resolve("references");
        Files.createDirectories(legacyFolder);
        UUID expert = UUID.randomUUID();
        UUID freeId = writeLegacyVideo(legacyFolder, expert, 0, "legacy-free.properties");
        UUID paidId = writeLegacyVideo(legacyFolder, expert, 12000, "legacy-paid.properties");

        VideoCatalog catalog = new VideoCatalog(db, tempDir.toString());
        catalog.importLegacyData();
        catalog.importLegacyData();

        assertEquals("FREE", accessMode(freeId));
        assertEquals("INDIVIDUAL", accessMode(paidId));
        assertEquals(1, classificationCount(freeId));
        assertEquals(1, classificationCount(paidId));
        assertEquals("PENDING", classificationStatus(freeId));
        assertEquals("NOT_STARTED", aiStatus(freeId));
        assertTrue(Files.exists(tempDir.resolve("references-imported/legacy-free.properties")));
        assertTrue(Files.exists(tempDir.resolve("references-imported/legacy-paid.properties")));
    }

    @Test
    void updatingAnExistingVideoDoesNotOverwritePackageAccessMode() throws Exception {
        VideoCatalog catalog = new VideoCatalog(db, tempDir.toString());
        UUID id = UUID.randomUUID();
        UUID expert = UUID.randomUUID();
        catalog.save(new VideoCatalog.ReferenceVideo(
            id, expert, null, "Package lesson", 5900, "READY", false, "video.mp4", 12.5,
            null, null, null, null, null, "SIDE", "PACKAGE_ONLY", "DRAFT"
        ));
        catalog.save(new VideoCatalog.ReferenceVideo(
            id, expert, null, "Updated package lesson", 5900, "READY", false, "video.mp4", 12.5,
            null, null, null, null, null, "SIDE", "INDIVIDUAL", "DRAFT"
        ));

        assertEquals("PACKAGE_ONLY", accessMode(id));
    }

    private UUID writeLegacyVideo(Path folder, UUID expert, int price, String filename) throws Exception {
        UUID id = UUID.randomUUID();
        Properties properties = new Properties();
        properties.setProperty("referenceId", id.toString());
        properties.setProperty("expertId", expert.toString());
        properties.setProperty("exerciseId", "PUSHUP");
        properties.setProperty("title", "Legacy lesson");
        properties.setProperty("priceKrw", Integer.toString(price));
        properties.setProperty("processingStatus", "READY");
        properties.setProperty("hidden", "false");
        properties.setProperty("originalFileName", "legacy.mp4");
        properties.setProperty("durationSeconds", "12.5");
        try (var writer = Files.newBufferedWriter(folder.resolve(filename))) {
            properties.store(writer, "VideoCatalog persistence fixture");
        }
        return id;
    }

    private String accessMode(UUID id) {
        return db.queryForObject(
            "SELECT access_mode FROM reference_videos WHERE reference_id = ?", String.class, id
        );
    }

    private int price(UUID id) {
        return db.queryForObject(
            "SELECT price_krw FROM reference_videos WHERE reference_id = ?", Integer.class, id
        );
    }

    private int classificationCount(UUID id) {
        return db.queryForObject(
            "SELECT COUNT(*) FROM reference_classifications WHERE reference_id = ?",
            Integer.class, id
        );
    }

    private String classificationStatus(UUID id) {
        return db.queryForObject(
            "SELECT review_status FROM reference_classifications WHERE reference_id = ?",
            String.class, id
        );
    }

    private String aiStatus(UUID id) {
        return db.queryForObject(
            "SELECT ai_status FROM reference_classifications WHERE reference_id = ?",
            String.class, id
        );
    }
}
