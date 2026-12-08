package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.util.Properties;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

class ReferenceClassificationServiceTest {
    private Connection keeper;
    private JdbcTemplate db;
    private ReferenceClassificationService classifications;
    private UUID expert;
    private UUID admin;
    @TempDir Path tempDir;

    @BeforeEach
    void setUp() throws Exception {
        String url = "jdbc:h2:mem:classification_"
            + UUID.randomUUID().toString().replace('-', '_')
            + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1";
        var dataSource = new DriverManagerDataSource(url, "sa", "");
        keeper = dataSource.getConnection();
        try (var statement = keeper.createStatement()) {
            statement.execute("CREATE DOMAIN IF NOT EXISTS TIMESTAMPTZ AS TIMESTAMP WITH TIME ZONE");
        }

        for (String migration : new String[] {
            "V1__create_video_tables.sql",
            "V2__optional_reference_exercise_and_pose_error.sql",
            "V6__common_comparison_exercises.sql",
            "V9__reference_exercise_catalog.sql"
        }) {
            ScriptUtils.executeSqlScript(
                keeper, new ClassPathResource("db/migration/" + migration)
            );
        }

        db = new JdbcTemplate(dataSource);
        dropH2Checks("REFERENCE_VIDEOS");
        ScriptUtils.executeSqlScript(
            keeper,
            new ClassPathResource(
                "db/migration/V10__reference_classification_and_gemini.sql"
            )
        );

        try (var statement = keeper.createStatement()) {
            for (String definition : new String[] {
                "description VARCHAR(2000)",
                "key_points VARCHAR(1000)",
                "filming_guide VARCHAR(1000)",
                "difficulty VARCHAR(40)",
                "filming_direction VARCHAR(40)",
                "access_mode VARCHAR(16) NOT NULL DEFAULT 'FREE'",
                "publication_status VARCHAR(16) NOT NULL DEFAULT 'PUBLISHED'"
            }) {
                statement.execute("ALTER TABLE reference_videos ADD COLUMN " + definition);
            }
        }

        try (var statement = keeper.createStatement()) {
            for (String definition : new String[] {
                "classification_raw_exercise_name VARCHAR(80)",
                "classification_family_code VARCHAR(16)",
                "classification_display_name VARCHAR(80)",
                "classification_review_status VARCHAR(24)",
                "classification_review_note VARCHAR(1000)",
                "classification_reviewed_by UUID",
                "classification_reviewed_at TIMESTAMP WITH TIME ZONE",
                "classification_version INTEGER",
                "classification_created_at TIMESTAMP WITH TIME ZONE",
                "classification_updated_at TIMESTAMP WITH TIME ZONE",
                "classification_ai_status VARCHAR(24)",
                "classification_ai_family_code VARCHAR(16)",
                "classification_ai_new_family_name VARCHAR(80)",
                "classification_ai_exercise_name VARCHAR(80)",
                "classification_ai_equipment VARCHAR(80)",
                "classification_ai_confidence DECIMAL(5,4)",
                "classification_ai_visual_evidence VARCHAR(1000)",
                "classification_ai_movement_summary VARCHAR(1500)",
                "classification_ai_model VARCHAR(80)",
                "classification_ai_error VARCHAR(500)",
                "classification_ai_analyzed_at TIMESTAMP WITH TIME ZONE",
            }) {
                statement.execute("ALTER TABLE reference_videos ADD COLUMN " + definition);
            }
            statement.execute("DROP TABLE reference_classifications");
        }

        classifications = new ReferenceClassificationService(
            db, new VideoCatalog(db, "data")
        );
        expert = UUID.randomUUID();
        admin = UUID.randomUUID();
    }

    private void dropH2Checks(String table) {
        for (String constraint : db.queryForList("""
            SELECT constraint_name FROM information_schema.table_constraints
            WHERE table_name = ? AND constraint_type = 'CHECK'
            """, String.class, table)) {
            db.execute("ALTER TABLE " + table + " DROP CONSTRAINT " + constraint);
        }
    }

    @AfterEach
    void tearDown() throws Exception {
        keeper.close();
    }

    private UUID video(String name, String status) {
        UUID id = UUID.randomUUID();
        db.update("""
            INSERT INTO reference_videos
              (reference_id, expert_id, exercise_id, title, price_krw,
               processing_status, original_file_name, duration_seconds)
            VALUES (?, ?, NULL, ?, 0, ?, 'video.mp4', 12.0)
            """, id, expert, name, status);
        classifications.register(id, name);
        return id;
    }

    private ReferenceClassificationService.Decision decision(
        String family, String newFamily, String displayName, int version
    ) {
        return new ReferenceClassificationService.Decision(
            family, newFamily, displayName, version
        );
    }

    @Test
    void categoryIsPendingUntilAdministratorAssignsIt() {
        UUID id = video("고블릿 스쿼트", "READY");

        assertFalse(classifications.classified(id));
        assertEquals("PENDING", classifications.classification(id).classificationStatus());
        assertEquals("EXPERT_INPUT", classifications.suggestion(
            classifications.classification(id)
        ).source());

        var saved = classifications.classify(
            id, admin, decision("SQUAT", null, "고블릿 스쿼트", 0)
        );

        assertEquals("CLASSIFIED", saved.classificationStatus());
        assertEquals("고블릿 스쿼트", saved.rawExerciseName());
        assertEquals("SQUAT", saved.familyCode());
        assertEquals("고블릿 스쿼트", saved.displayName());
        assertTrue(classifications.classified(id));
        assertEquals("READY", db.queryForObject(
            "SELECT processing_status FROM reference_videos WHERE reference_id = ?",
            String.class, id
        ));
        assertEquals("SQUAT", db.queryForObject(
            "SELECT exercise_id FROM reference_videos WHERE reference_id = ?",
            String.class, id
        ));
        assertEquals(1, db.queryForObject(
            "SELECT COUNT(*) FROM reference_classification_history WHERE reference_id = ?",
            Integer.class, id
        ));
    }

    @Test
    void classificationWaitsUntilYoloMarksVideoReady() {
        UUID id = video("케틀벨 스윙", "PROCESSING");

        assertThrows(ApiException.class, () -> classifications.classify(
            id, admin, decision(null, "케틀벨", "케틀벨 스윙", 0)
        ));
        assertFalse(classifications.classified(id));
        assertEquals(3, db.queryForObject(
            "SELECT COUNT(*) FROM reference_exercises", Integer.class
        ));
    }

    @Test
    void previouslyClassifiedNameCanSuggestButCannotAssignAutomatically() {
        UUID first = video("덤벨 스쿼트", "READY");
        classifications.classify(
            first, admin, decision("SQUAT", null, "고블릿 스쿼트", 0)
        );

        UUID next = video("덤벨 스쿼트", "READY");
        var suggestion = classifications.suggestion(classifications.classification(next));

        assertEquals("PREVIOUS_CLASSIFICATION", suggestion.source());
        assertEquals("고블릿 스쿼트", suggestion.displayName());
        assertFalse(classifications.classified(next));
        assertNull(db.queryForObject(
            "SELECT exercise_id FROM reference_videos WHERE reference_id = ?",
            String.class, next
        ));
    }

    @Test
    void expertNameChangeClearsOnlyTheDatabaseCategory() {
        UUID id = video("덤벨 스쿼트", "READY");
        classifications.classify(
            id, admin, decision("SQUAT", null, "고블릿 스쿼트", 0)
        );

        classifications.reset(id, "바벨 스쿼트", expert);
        var changed = classifications.classification(id);

        assertEquals("PENDING", changed.classificationStatus());
        assertEquals("바벨 스쿼트", changed.rawExerciseName());
        assertFalse(classifications.classified(id));
        assertEquals("READY", db.queryForObject(
            "SELECT processing_status FROM reference_videos WHERE reference_id = ?",
            String.class, id
        ));
        assertNull(db.queryForObject(
            "SELECT exercise_id FROM reference_videos WHERE reference_id = ?",
            String.class, id
        ));
        assertEquals("덤벨 스쿼트", db.queryForObject("""
            SELECT old_raw_name FROM reference_classification_history
            WHERE reference_id = ? AND reason = 'EXPERT_UPDATED'
            """, String.class, id));
    }

    @Test
    void geminiSuggestionDoesNotChangeDatabaseClassification() {
        UUID id = video("맨몸 스쿼트", "READY");
        db.update("""
            UPDATE reference_videos
            SET classification_ai_status = 'COMPLETED', classification_ai_family_code = 'SQUAT',
                classification_ai_exercise_name = '맨몸 스쿼트', classification_ai_equipment = '없음',
                classification_ai_confidence = 0.91, classification_ai_visual_evidence = '무릎과 골반이 함께 굽혀짐',
                classification_ai_movement_summary = '서 있는 자세에서 내려갔다가 다시 일어남',
                classification_ai_model = 'gemini-3.8-flash'
            WHERE reference_id = ?
            """, id);

        var suggestion = classifications.suggestion(classifications.classification(id));

        assertEquals("GEMINI", suggestion.source());
        assertEquals("SQUAT", suggestion.familyCode());
        assertEquals("맨몸 스쿼트", suggestion.displayName());
        assertEquals(0.91, suggestion.confidence());
        assertFalse(classifications.classified(id));
        assertNull(db.queryForObject(
            "SELECT exercise_id FROM reference_videos WHERE reference_id = ?",
            String.class, id
        ));
    }

    @Test
    void newExerciseFamilyIsCreatedOnlyWhenAdministratorClassifies() {
        UUID id = video("바디웨이브", "READY");
        db.update("""
            UPDATE reference_videos
            SET classification_ai_status = 'COMPLETED', classification_ai_new_family_name = '웨이브',
                classification_ai_exercise_name = '바디웨이브', classification_ai_confidence = 0.84,
                classification_ai_model = 'gemini-3.8-flash'
            WHERE reference_id = ?
            """, id);

        var suggestion = classifications.suggestion(classifications.classification(id));
        assertEquals("NEW", suggestion.familyCode());
        assertEquals("웨이브", suggestion.newFamilyName());
        assertEquals(3, db.queryForObject(
            "SELECT COUNT(*) FROM reference_exercises", Integer.class
        ));
        assertFalse(classifications.classified(id));

        var saved = classifications.classify(
            id, admin, decision(null, suggestion.newFamilyName(), suggestion.displayName(), 0)
        );
        assertEquals("CLASSIFIED", saved.classificationStatus());
        assertEquals(4, db.queryForObject(
            "SELECT COUNT(*) FROM reference_exercises", Integer.class
        ));
    }

    @Test
    void staleClassificationVersionIsRejected() {
        UUID id = video("스쿼트", "READY");
        classifications.classify(
            id, admin, decision("SQUAT", null, "스쿼트", 0)
        );

        assertThrows(ApiException.class, () -> classifications.classify(
            id, admin, decision("PUSHUP", null, "푸시업", 0)
        ));
        assertEquals("SQUAT", classifications.classification(id).familyCode());
    }

    @Test
    void legacyImportCreatesPendingClassificationAndArchivesTheSource() throws Exception {
        Path legacyFolder = tempDir.resolve("references");
        Files.createDirectories(legacyFolder);
        UUID id = UUID.randomUUID();
        Properties properties = new Properties();
        properties.setProperty("referenceId", id.toString());
        properties.setProperty("expertId", expert.toString());
        properties.setProperty("title", "Legacy lesson");
        properties.setProperty("priceKrw", "0");
        properties.setProperty("processingStatus", "READY");
        properties.setProperty("originalFileName", "legacy.mp4");
        properties.setProperty("durationSeconds", "12.5");
        try (var writer = Files.newBufferedWriter(legacyFolder.resolve("legacy.properties"))) {
            properties.store(writer, "legacy video fixture");
        }

        VideoCatalog catalog = new VideoCatalog(db, tempDir.toString());
        catalog.importLegacyData();
        catalog.importLegacyData();

        var saved = classifications.classification(id);
        assertEquals("Legacy lesson", saved.rawExerciseName());
        assertEquals("PENDING", saved.classificationStatus());
        assertEquals("NOT_STARTED", saved.aiStatus());
        assertNull(saved.familyCode());
        assertNull(saved.displayName());
        assertEquals(1, db.queryForObject(
            """
            SELECT COUNT(*) FROM reference_videos
            WHERE reference_id = ? AND classification_raw_exercise_name IS NOT NULL
            """,
            Integer.class, id
        ));
        assertTrue(Files.exists(tempDir.resolve("references-imported/legacy.properties")));
    }

    @Test
    void backfillIsIdempotentAndPreservesExistingClassificationAndVideoData() throws Exception {
        UUID missingId = UUID.randomUUID();
        db.update("""
            INSERT INTO reference_videos
                (reference_id, expert_id, exercise_id, title, price_krw,
                 processing_status, original_file_name, duration_seconds)
            VALUES (?, ?, 'LEGACY_MOVE', 'Legacy existing', 1200, 'READY', 'old.mp4', 15.0)
            """, missingId, expert);

        UUID classifiedId = video("Preserved lesson", "READY");
        classifications.classify(
            classifiedId, admin, decision("SQUAT", null, "Preserved lesson", 0)
        );
        db.update("""
            UPDATE reference_videos
            SET classification_ai_status = 'COMPLETED',
                classification_ai_exercise_name = 'Preserved AI suggestion'
            WHERE reference_id = ?
            """, classifiedId);
        int preservedVersion = classifications.classification(classifiedId).version();

        VideoCatalog catalog = new VideoCatalog(db, tempDir.toString());
        catalog.importLegacyData();
        catalog.importLegacyData();

        var repaired = classifications.classification(missingId);
        assertEquals("LEGACY_MOVE", repaired.rawExerciseName());
        assertEquals("PENDING", repaired.classificationStatus());
        assertEquals("NOT_STARTED", repaired.aiStatus());
        assertNull(repaired.familyCode());
        assertNull(repaired.displayName());
        assertEquals(1, db.queryForObject(
            """
            SELECT COUNT(*) FROM reference_videos
            WHERE reference_id = ? AND classification_raw_exercise_name IS NOT NULL
            """,
            Integer.class, missingId
        ));

        var preserved = classifications.classification(classifiedId);
        assertEquals("CLASSIFIED", preserved.classificationStatus());
        assertEquals("SQUAT", preserved.familyCode());
        assertEquals("Preserved lesson", preserved.displayName());
        assertEquals("COMPLETED", preserved.aiStatus());
        assertEquals("Preserved AI suggestion", preserved.aiExerciseName());
        assertEquals(preservedVersion, preserved.version());

        assertEquals("Preserved lesson", db.queryForObject(
            "SELECT title FROM reference_videos WHERE reference_id = ?", String.class, classifiedId
        ));
        assertEquals("SQUAT", db.queryForObject(
            "SELECT exercise_id FROM reference_videos WHERE reference_id = ?", String.class, classifiedId
        ));
        assertEquals(1200, db.queryForObject(
            "SELECT price_krw FROM reference_videos WHERE reference_id = ?", Integer.class, missingId
        ));
    }

    @Test
    void listReturnsPendingItemWhenClassificationRowIsMissing() {
        UUID id = UUID.randomUUID();
        db.update("""
            INSERT INTO reference_videos
                (reference_id, expert_id, title, price_krw, processing_status,
                 original_file_name, duration_seconds)
            VALUES (?, ?, 'Unclassified lesson', 0, 'READY', 'video.mp4', 10.0)
            """, id, expert);

        var items = classifications.list();

        assertEquals(1, items.size());
        assertEquals(id, items.get(0).video().referenceId());
        assertEquals("PENDING", items.get(0).classification().classificationStatus());
        assertEquals("NOT_STARTED", items.get(0).classification().aiStatus());
        assertNull(items.get(0).classification().familyCode());
        assertNull(items.get(0).classification().displayName());
    }
}
