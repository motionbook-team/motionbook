package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.Connection;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
            "V9__reference_exercise_catalog_and_requests.sql",
            "V10__allow_dynamic_reference_exercises.sql",
            "V11__reference_classification_review.sql",
            "V12__gemini_exercise_classification.sql"
        }) {
            ScriptUtils.executeSqlScript(
                keeper, new ClassPathResource("db/migration/" + migration)
            );
        }

        db = new JdbcTemplate(dataSource);
        dropH2Checks("REFERENCE_VIDEOS");
        dropH2Checks("REFERENCE_CLASSIFICATIONS");
        ScriptUtils.executeSqlScript(
            keeper,
            new ClassPathResource(
                "db/migration/V14__separate_video_readiness_from_classification.sql"
            )
        );

        try (var statement = keeper.createStatement()) {
            for (String definition : new String[] {
                "description VARCHAR(2000)",
                "key_points VARCHAR(1000)",
                "filming_guide VARCHAR(1000)",
                "difficulty VARCHAR(40)",
                "filming_direction VARCHAR(40)"
            }) {
                statement.execute("ALTER TABLE reference_videos ADD COLUMN " + definition);
            }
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
            UPDATE reference_classifications
            SET ai_status = 'COMPLETED', ai_family_code = 'SQUAT',
                ai_exercise_name = '맨몸 스쿼트', ai_equipment = '없음',
                ai_confidence = 0.91, ai_visual_evidence = '무릎과 골반이 함께 굽혀짐',
                ai_movement_summary = '서 있는 자세에서 내려갔다가 다시 일어남',
                ai_model = 'gemini-3.8-flash'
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
            UPDATE reference_classifications
            SET ai_status = 'COMPLETED', ai_new_family_name = '웨이브',
                ai_exercise_name = '바디웨이브', ai_confidence = 0.84,
                ai_model = 'gemini-3.8-flash'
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
}
