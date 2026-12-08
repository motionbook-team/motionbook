package com.motionbook;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named = "MOTIONBOOK_RESULT_PG_TEST", matches = "true")
class AnalysisResultPostgresTest {
    @BeforeAll
    static void migrateValidationDatabaseToCurrentSchema() {
        String url = System.getenv("MOTIONBOOK_DB_URL");
        assertEquals("jdbc:postgresql://127.0.0.1:55663/motionbook_result_test", url, "Migration requires the isolated test database");
        var source = new org.springframework.jdbc.datasource.DriverManagerDataSource(
            url, System.getenv("MOTIONBOOK_DB_USER"), System.getenv("MOTIONBOOK_DB_PASSWORD"));
        Flyway.configure().dataSource(source).locations("classpath:db/migration").load().migrate();
    }

    private static final Pattern LOCAL_TEST_DB = Pattern.compile(
        "jdbc:postgresql://(?:127\\.0\\.0\\.1|localhost|\\[::1\\]):([1-9][0-9]{0,4})/([a-zA-Z0-9_]+)"
    );
    private static final List<String> FEEDBACK = List.of("첫 피드백", "전문가 비교 · 깊이");
    private Connection connection;
    private JdbcTemplate db;
    private AnalysisResultStorage storage;
    private AnalysisResultReader reader;
    private final UUID uploadId = UUID.randomUUID();
    private final UUID analysisId = UUID.randomUUID();

    @BeforeEach
    void connectToValidationDatabase() throws SQLException {
        String url = System.getenv("MOTIONBOOK_DB_URL");
        String user = System.getenv("MOTIONBOOK_DB_USER");
        String password = System.getenv("MOTIONBOOK_DB_PASSWORD");
        var target = LOCAL_TEST_DB.matcher(url);
        assertTrue(target.matches(), "포트와 DB 이름을 명시한 로컬 검증용 PostgreSQL URL이 필요합니다.");
        assertNotEquals("55432", target.group(1), "기존 개발 DB 포트는 사용할 수 없습니다.");
        String database = target.group(2);
        assertNotEquals("motionbook", database, "기존 개발 DB는 사용할 수 없습니다.");

        connection = DriverManager.getConnection(url, user, password);
        db = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
        assertEquals(database, db.queryForObject("SELECT current_database()", String.class));
        assertEquals(user, db.queryForObject("SELECT current_user", String.class));
        assertEquals(38, db.queryForObject("SELECT max(version::int) FROM public.flyway_schema_history WHERE success", Integer.class));

        connection.setAutoCommit(false);
        db.update("""
            INSERT INTO public.user_video_uploads
              (upload_id, exercise_id, original_file_name, duration_seconds)
            VALUES (?, 'SQUAT', 'result-storage-test.mp4', 1)
            """, uploadId);
        db.update("""
            INSERT INTO public.analysis_jobs (analysis_id, upload_id, status, analysis_mode)
            VALUES (?, ?, 'COMPLETED', 'PRECISION')
            """, analysisId, uploadId);
        var config = new AnalysisResultFallbackConfiguration();
        var mapper = JsonMapper.builder().build();
        storage = config.fallbackAnalysisResultStorage(db, mapper);
        reader = config.analysisResultReader(db, mapper);
    }

    @AfterEach
    void rollbackTestRows() throws SQLException {
        if (connection == null) return;
        try (var activeConnection = connection) {
            if (!activeConnection.getAutoCommit()) {
                activeConnection.rollback();
                activeConnection.setAutoCommit(true);
                assertEquals(0, db.queryForObject("""
                    SELECT (SELECT count(*) FROM public.analysis_jobs WHERE analysis_id = ?)
                         + (SELECT count(*) FROM public.user_video_uploads WHERE upload_id = ?)
                    """, Integer.class, analysisId, uploadId));
            }
        }
    }

    @Test
    void savesZeroAndPreservesFeedbackAndRepetitionDistinction() {
        var details = Map.<String, Object>of("repetitions", Map.of("completed", 0));
        storage.save(payload(0, details));

        var result = reader.find(analysisId);
        assertEquals(analysisId, result.get("analysisId"));
        assertEquals("SQUAT", result.get("exerciseId"));
        assertEquals("PRECISION", result.get("analysisMode"));
        assertEquals(0.0, result.get("score"));
        assertEquals(FEEDBACK, result.get("feedback"));
        assertEquals(details, result.get("squatDetails"));
        var mapper = JsonMapper.builder().build();
        assertEquals(mapper.valueToTree(FEEDBACK),
            mapper.readTree(db.queryForObject("""
                SELECT result_feedback_json FROM public.analysis_jobs WHERE analysis_id = ?
                """, String.class, analysisId)));
    }

    @Test
    void savesHundredAndOmitsNullDetailsFromResponse() {
        storage.save(payload(100, null));
        assertEquals(100.0, reader.find(analysisId).get("score"));
        assertFalse(reader.find(analysisId).containsKey("squatDetails"));
        assertEquals(Boolean.TRUE, db.queryForObject("""
            SELECT result_squat_details_json IS NULL FROM public.analysis_jobs
            WHERE analysis_id = ?
            """, Boolean.class, analysisId));
    }

    @Test
    void savesObservationWithNullScoreAndVersionedPlankDetailsAndArtifacts() {
        db.update("UPDATE public.user_video_uploads SET exercise_id = 'PLANK' WHERE upload_id = ?", uploadId);
        var details = Map.<String, Object>of(
            "observationStatus", "SUPPORTED_SET_CANDIDATES",
            "sets", List.of(Map.of("setId", 1, "observedSupportSeconds", 18.5))
        );
        var artifacts = List.of(Map.<String, Object>of(
            "key", "SETS",
            "mediaType", "text/csv",
            "sizeBytes", 128,
            "sha256", "a".repeat(64)
        ));
        String algorithmVersion = "plank-research-v1+sha256." + "b".repeat(64);
        storage.save(AnalysisResultPayload.observation(
            analysisId, "PLANK", List.of("관측 후보를 확인했습니다."),
            algorithmVersion, 1, details, artifacts
        ));

        var result = reader.find(analysisId);
        assertNull(result.get("score"));
        assertEquals("OBSERVATION", result.get("resultKind"));
        assertEquals(1, result.get("resultSchemaVersion"));
        assertEquals(algorithmVersion, result.get("algorithmVersion"));
        assertEquals(details, result.get("plankDetails"));
        assertEquals(artifacts, result.get("artifacts"));
        assertEquals(Boolean.TRUE, db.queryForObject("""
            SELECT result_score IS NULL FROM public.analysis_jobs WHERE analysis_id = ?
            """, Boolean.class, analysisId));
    }

    @Test
    void rejectsInvalidScoresWithoutSaving() {
        for (double score : new double[] {-1, 101, Double.NaN, Double.POSITIVE_INFINITY}) {
            assertThrows(IllegalArgumentException.class, () -> storage.save(payload(score, null)));
        }
        assertThrows(ApiException.class, () -> reader.find(analysisId));
    }

    @Test
    void rejectsBothKindsOfDuplicateWithoutReplacingOriginal() {
        var original = payload(87.5, null);
        storage.save(original);
        assertThrows(IllegalStateException.class, () -> storage.save(original));
        assertThrows(IllegalStateException.class, () -> storage.save(payload(99, null)));
        assertEquals(87.5, reader.find(analysisId).get("score"));
        assertEquals(1, db.queryForObject("""
            SELECT count(*) FROM public.analysis_jobs WHERE analysis_id = ? AND result_feedback_json IS NOT NULL
            """, Integer.class, analysisId));
    }

    private AnalysisResultPayload payload(double score, Map<String, Object> details) {
        return new AnalysisResultPayload(analysisId, "SQUAT", score, FEEDBACK, details);
    }
}
