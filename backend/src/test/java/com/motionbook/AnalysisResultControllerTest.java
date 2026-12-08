package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.MemberAuthController;
import com.motionbook.auth.MemberAuthErrorHandler;
import com.motionbook.auth.MemberAuthService;
import com.motionbook.auth.MemberRepository;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class AnalysisResultControllerTest {
    private static final String COMMON = "COMMON_COMPARISON";
    private static final String PRECISION = "PRECISION";
    private static final String STUDIO = "MODEL_INFERENCE";
    private static final String RESULT = "/api/analyses/{id}/result";
    private static final String DETAILS = "/api/analyses/{id}/details";
    private static final String NOT_FOUND = "분석 요청을 찾을 수 없습니다.";
    private static JdbcTemplate db;

    @TempDir Path uploads;
    private final UUID alice = UUID.randomUUID(), bob = UUID.randomUUID(), admin = UUID.randomUUID();
    private MockMvc mvc;
    private AnalysisResultReader reader;
    private StudioModelWorkflowService studio;
    private AnalysisWorkflowService workflow;

    @BeforeAll
    static void startDatabase() {
        if ("true".equals(System.getenv("MOTIONBOOK_REPORT_PG_TEST"))) {
            String url = System.getenv("MOTIONBOOK_DB_URL");
            assertNotNull(url);
            assertTrue(url.matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/motionbook_result_ownership_test"),
                "Use a disposable, local PostgreSQL database for this suite.");
            var source = new DriverManagerDataSource(url, System.getenv("MOTIONBOOK_DB_USER"),
                System.getenv("MOTIONBOOK_DB_PASSWORD"));
            db = new JdbcTemplate(source);
            assertEquals("motionbook_result_ownership_test",
                db.queryForObject("SELECT current_database()", String.class));
            Flyway.configure().dataSource(source).load().migrate();
            return;
        }

        db = new JdbcTemplate(new DriverManagerDataSource(
            "jdbc:h2:mem:analysis_report_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1", "sa", ""));
        db.execute("CREATE TABLE members (member_id UUID, email VARCHAR, password_hash VARCHAR, role VARCHAR, nickname VARCHAR, profile_image_key VARCHAR, credential_version BIGINT DEFAULT 0)");
        db.execute("""
            CREATE TABLE user_video_uploads (upload_id UUID, exercise_id VARCHAR,
                original_file_name VARCHAR, duration_seconds DOUBLE PRECISION)
            """);
        db.execute("""
            CREATE TABLE analysis_jobs (analysis_id UUID PRIMARY KEY, reference_id UUID, upload_id UUID, user_id UUID,
                status VARCHAR, analysis_mode VARCHAR, result_exercise_id VARCHAR, result_score DOUBLE PRECISION,
                result_feedback_json VARCHAR, result_squat_details_json VARCHAR, result_created_at TIMESTAMP WITH TIME ZONE,
                result_result_kind VARCHAR(16), result_result_schema_version INTEGER, result_algorithm_version VARCHAR(160),
                result_plank_details_json VARCHAR, result_artifacts_json VARCHAR, result_model_family VARCHAR(24),
                result_model_version VARCHAR(100), result_feature_schema VARCHAR(80), result_predicted_label VARCHAR(64),
                result_confidence DOUBLE PRECISION, result_pose_quality DOUBLE PRECISION)
            """);

    }

    @BeforeEach
    void setUp() {
        insertMember(alice, "USER");
        insertMember(bob, "USER");
        insertMember(admin, "ADMIN");
        var mapper = JsonMapper.builder().build();
        var storedResults = new AnalysisResultFallbackConfiguration().analysisResultReader(db, mapper);
        reader = mock(AnalysisResultReader.class);
        when(reader.find(any())).thenAnswer(call -> storedResults.find(call.getArgument(0)));
        var reports = new AnalysisReportService(db, reader, mapper, uploads.toString());
        var auth = new MemberAuthService(new MemberRepository(db));
        var current = new CurrentMember(auth);
        studio = mock(StudioModelWorkflowService.class);
        workflow = mock(AnalysisWorkflowService.class);
        mvc = MockMvcBuilders.standaloneSetup(new AnalysisResultController(reports, current),
                new StudioModelController(studio, workflow), new MemberAuthController(auth, current, null))
            .setControllerAdvice(new ApiErrorHandler(), new MemberAuthErrorHandler()).build();
    }

    @Test
    void ownerReceivesExistingCommonAndPrecisionResponse() throws Exception {
        for (String mode : List.of(COMMON, PRECISION)) {
            UUID id = job(alice, mode, "COMPLETED");
            saveResult(id);
            mvc.perform(get(RESULT, id).session(session(alice)))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.analysisId").value(id.toString())).andExpect(jsonPath("$.analysisMode").value(mode))
                .andExpect(jsonPath("$.score").value(92.0)).andExpect(jsonPath("$.feedback[0]").value("saved"));
        }
    }

    @Test
    void plankArtifactDownloadRequiresOwnerAndListedIntegrityCheckedFile() throws Exception {
        UUID id = job(alice, PRECISION, "COMPLETED");
        db.update("""
            UPDATE user_video_uploads SET exercise_id = 'PLANK'
            WHERE upload_id = (SELECT upload_id FROM analysis_jobs WHERE analysis_id = ?)
            """, id);
        byte[] bytes = "set_id,observed_support_seconds\n1,18.5\n".getBytes(StandardCharsets.UTF_8);
        Path artifact = uploads.resolve("runs").resolve(id.toString()).resolve("analysis").resolve("sets.csv");
        Files.createDirectories(artifact.getParent());
        Files.write(artifact, bytes);
        String hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        String artifacts = JsonMapper.builder().build().writeValueAsString(List.of(
            java.util.Map.of(
                "key", "SETS",
                "mediaType", "text/csv",
                "sizeBytes", bytes.length,
                "sha256", hash
            )
        ));
        db.update("""
            UPDATE analysis_jobs SET result_exercise_id='PLANK', result_score=NULL,
                result_feedback_json='[]', result_result_kind='OBSERVATION',
                result_result_schema_version=1, result_algorithm_version='plank-research-v1',
                result_plank_details_json='{}', result_artifacts_json=ARTIFACTS_PARAMETER,
                result_created_at=now() WHERE analysis_id=?
            """.replace("ARTIFACTS_PARAMETER", "true".equals(System.getenv("MOTIONBOOK_REPORT_PG_TEST")) ? "CAST(? AS jsonb)" : "?"), artifacts, id);

        mvc.perform(get("/api/analyses/{id}/artifacts/SETS", id).session(session(alice)))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(content().contentType("text/csv"))
            .andExpect(content().bytes(bytes));
        mvc.perform(get("/api/analyses/{id}/artifacts/SETS", id).session(session(bob)))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/analyses/{id}/artifacts/SETS", id).session(session(admin)))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/analyses/{id}/artifacts/SETS", id))
            .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/analyses/{id}/artifacts/unknown", id).session(session(alice)))
            .andExpect(status().isNotFound());
    }

    @Test
    void ownerCanReadNotComparablePlankObservationAndListedArtifacts() throws Exception {
        UUID id = job(alice, PRECISION, "NOT_COMPARABLE");
        db.update("""
            UPDATE user_video_uploads SET exercise_id = 'PLANK'
            WHERE upload_id = (SELECT upload_id FROM analysis_jobs WHERE analysis_id = ?)
            """, id);
        byte[] bytes = "set_id,observed_support_seconds\n1,8.0\n".getBytes(StandardCharsets.UTF_8);
        Path artifact = uploads.resolve("runs").resolve(id.toString()).resolve("analysis").resolve("sets.csv");
        Files.createDirectories(artifact.getParent());
        Files.write(artifact, bytes);
        String hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        String artifacts = JsonMapper.builder().build().writeValueAsString(List.of(
            java.util.Map.of(
                "key", "SETS",
                "mediaType", "text/csv",
                "sizeBytes", bytes.length,
                "sha256", hash
            )
        ));
        db.update("""
            UPDATE analysis_jobs SET result_exercise_id='PLANK', result_score=NULL,
                result_feedback_json='[]', result_result_kind='OBSERVATION',
                result_result_schema_version=1, result_algorithm_version='plank-research-v1',
                result_plank_details_json='{"observationStatus":"INSUFFICIENT_OBSERVATION"}',
                result_artifacts_json=ARTIFACTS_PARAMETER, result_created_at=now()
            WHERE analysis_id=?
            """.replace("ARTIFACTS_PARAMETER", "true".equals(System.getenv("MOTIONBOOK_REPORT_PG_TEST")) ? "CAST(? AS jsonb)" : "?"), artifacts, id);

        mvc.perform(get(RESULT, id).session(session(alice)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.exerciseId").value("PLANK"))
            .andExpect(jsonPath("$.resultKind").value("OBSERVATION"))
            .andExpect(jsonPath("$.score").value(org.hamcrest.Matchers.nullValue()))
            .andExpect(jsonPath("$.plankDetails.observationStatus").value("INSUFFICIENT_OBSERVATION"));
        mvc.perform(get("/api/analyses/{id}/artifacts/SETS", id).session(session(alice)))
            .andExpect(status().isOk())
            .andExpect(content().contentType("text/csv"))
            .andExpect(content().bytes(bytes));
        mvc.perform(get(RESULT, id).session(session(bob))).andExpect(status().isNotFound());
        mvc.perform(get(RESULT, id).session(session(admin))).andExpect(status().isNotFound());
        mvc.perform(get(RESULT, id)).andExpect(status().isUnauthorized());
    }

    @Test
    void otherMemberAdminAndAnonymousCannotReadOrDistinguishResultState() throws Exception {
        UUID completed = job(alice, COMMON, "COMPLETED");
        UUID queued = job(alice, PRECISION, "QUEUED");
        saveResult(completed);
        for (UUID id : List.of(completed, queued, UUID.randomUUID())) {
            mvc.perform(get(RESULT, id).session(session(bob)).param("memberId", alice.toString()))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.message").value(NOT_FOUND));
            mvc.perform(get(RESULT, id).session(session(admin)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.message").value(NOT_FOUND));
            mvc.perform(get(RESULT, id)).andExpect(status().isUnauthorized())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.message").value("로그인이 필요합니다."));
        }
        verifyNoInteractions(reader);
    }

    @Test
    void oldAnonymousFormalJobsNeverQualifyAsStudioOrMemberJobs() throws Exception {
        for (String mode : List.of(COMMON, PRECISION)) {
            UUID id = job(null, mode, "COMPLETED");
            saveResult(id);
            mvc.perform(get(RESULT, id)).andExpect(status().isUnauthorized());
            mvc.perform(get(RESULT, id).session(session(alice))).andExpect(status().isNotFound());
            mvc.perform(get(DETAILS, id).session(session(alice))).andExpect(status().isNotFound());
        }
        verifyNoInteractions(reader);
    }

    @Test
    void authorizedIncompleteJobsStillReturnConflictBeforeReading() throws Exception {
        for (String state : List.of("QUEUED", "EXTRACTING", "COMPARING", "FAILED", "NOT_COMPARABLE")) {
            UUID id = job(alice, COMMON, state);
            mvc.perform(get(RESULT, id).session(session(alice))).andExpect(status().isConflict());
            mvc.perform(get(DETAILS, id).session(session(alice))).andExpect(status().isConflict());
        }
        verifyNoInteractions(reader);
    }

    @Test
    void commonDetailsChecksOwnerAndModeBeforeOpeningFile() throws Exception {
        UUID common = job(alice, COMMON, "COMPLETED");
        UUID precision = job(alice, PRECISION, "COMPLETED");
        UUID model = job(null, STUDIO, "COMPLETED");
        writeDetails(common, "{\"schemaVersion\":2,\"analysisMode\":\"COMMON_COMPARISON\"}");
        mvc.perform(get(DETAILS, common).session(session(alice))).andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store")).andExpect(jsonPath("$.schemaVersion").value(2));

        writeDetails(common, "invalid JSON");
        writeDetails(precision, "invalid JSON");
        writeDetails(model, "invalid JSON");
        mvc.perform(get(DETAILS, common).session(session(bob)))
            .andExpect(status().isNotFound()).andExpect(jsonPath("$.message").value(NOT_FOUND));
        mvc.perform(get(DETAILS, common)).andExpect(status().isUnauthorized());
        mvc.perform(get(DETAILS, precision).session(session(alice)))
            .andExpect(status().isNotFound()).andExpect(jsonPath("$.message").value(NOT_FOUND));
        mvc.perform(get(DETAILS, model).session(session(alice)))
            .andExpect(status().isNotFound()).andExpect(jsonPath("$.message").value(NOT_FOUND));
        verifyNoInteractions(reader);
    }

    @Test
    void authorizedCompletedJobWithoutResultOrDetailsRetainsNotFound() throws Exception {
        UUID id = job(alice, COMMON, "COMPLETED");
        mvc.perform(get(RESULT, id).session(session(alice))).andExpect(status().isNotFound())
            .andExpect(jsonPath("$.message").value("Analysis result has not been saved."));
        mvc.perform(get(DETAILS, id).session(session(alice))).andExpect(status().isNotFound())
            .andExpect(jsonPath("$.message").value("Common comparison details are unavailable."));
    }

    @Test
    void studioPostGrantsOnlyCreatorSessionAndOnlyModelResult() throws Exception {
        UUID id = job(null, STUDIO, "QUEUED");
        when(studio.submit(eq("SQUAT"), any())).thenReturn(new AnalysisWorkflowService.Submission(id, "QUEUED"));
        when(workflow.studioStatus(id)).thenReturn(new AnalysisWorkflowService.AnalysisStatus(
            id, "QUEUED", null, null, null, null, null, null));
        var receipt = mvc.perform(multipart("/api/studio/model-analyses")
                .file(new MockMultipartFile("video", "studio.mp4", "video/mp4", new byte[] {1}))
                .param("exerciseId", "SQUAT"))
            .andExpect(status().isAccepted()).andExpect(jsonPath("$.analysisId").value(id.toString())).andReturn();
        var creator = (MockHttpSession) receipt.getRequest().getSession(false);
        assertNotNull(creator);
        assertNull(creator.getAttribute(CurrentMember.SESSION_MEMBER_ID));
        mvc.perform(get("/api/studio/model-analyses/{id}/status", id).session(creator))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("QUEUED"));
        mvc.perform(get(RESULT, id).session(creator)).andExpect(status().isConflict());
        mvc.perform(get("/api/auth/me").session(creator)).andExpect(status().isUnauthorized());
        mvc.perform(get(RESULT, id).session(new MockHttpSession())).andExpect(status().isUnauthorized());
        mvc.perform(get(RESULT, id).session(session(admin))).andExpect(status().isNotFound());
        mvc.perform(get(DETAILS, id).session(creator)).andExpect(status().isUnauthorized());
        verifyNoInteractions(reader);

        db.update("UPDATE analysis_jobs SET status = 'COMPLETED' WHERE analysis_id = ?", id);
        db.update("""
            UPDATE analysis_jobs SET result_exercise_id='SQUAT', result_model_family='XGBOOST',
                result_model_version='test', result_feature_schema='test', result_predicted_label='GOOD',
                result_confidence=0.9, result_pose_quality=0.8, result_feedback_json='["saved"]',
                result_result_kind='MODEL_INFERENCE', result_result_schema_version=1,
                result_algorithm_version='test', result_artifacts_json='[]', result_created_at=now()
            WHERE analysis_id=?
            """, id);
        mvc.perform(get(RESULT, id).session(creator)).andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(jsonPath("$.analysisMode").value(STUDIO)).andExpect(jsonPath("$.predictedLabel").value("GOOD"));

        var credentials = JsonMapper.builder().build().writeValueAsString(java.util.Map.of(
            "email", UUID.randomUUID() + "@example.test", "password", UUID.randomUUID().toString()
        ));
        mvc.perform(post("/api/auth/signup").session(creator).header("X-MotionBook-Auth", "1")
                .contentType("application/json").content(credentials))
            .andExpect(status().isCreated());
        mvc.perform(get(RESULT, id).session(creator)).andExpect(status().isOk());
        var login = mvc.perform(post("/api/auth/login").session(creator).header("X-MotionBook-Auth", "1")
                .contentType("application/json").content(credentials))
            .andExpect(status().isOk()).andReturn();
        var memberSession = (MockHttpSession) login.getRequest().getSession(false);
        assertNotNull(memberSession);
        assertTrue(creator.isInvalid());
        assertNotEquals(creator.getId(), memberSession.getId());
        mvc.perform(get(RESULT, id).session(memberSession)).andExpect(status().isNotFound());
        mvc.perform(post("/api/auth/logout").session(memberSession).header("X-MotionBook-Auth", "1"))
            .andExpect(status().isNoContent());
        assertTrue(memberSession.isInvalid());
        mvc.perform(get(RESULT, id)).andExpect(status().isUnauthorized());
    }

    private void insertMember(UUID id, String role) {
        db.update("INSERT INTO members (member_id, email, password_hash, role) VALUES (?, ?, ?, ?)",
            id, id + "@example.test", "test-fixture", role);
    }

    private UUID job(UUID member, String mode, String state) {
        UUID upload = UUID.randomUUID();
        UUID id = UUID.randomUUID();
        db.update("""
            INSERT INTO user_video_uploads (upload_id, exercise_id, original_file_name, duration_seconds)
            VALUES (?, 'SQUAT', 'fixture.mp4', 1)
            """, upload);
        db.update("""
            INSERT INTO analysis_jobs (analysis_id, upload_id, user_id, analysis_mode, status)
            VALUES (?, ?, ?, ?, ?)
            """, id, upload, member, mode, state);
        return id;
    }

    private void saveResult(UUID id) {
        db.update("""
            UPDATE analysis_jobs SET result_exercise_id='SQUAT', result_score=92,
                result_feedback_json='["saved"]', result_result_kind='SCORED',
                result_result_schema_version=1, result_algorithm_version='legacy-scored-v1',
                result_artifacts_json='[]', result_created_at=now()
            WHERE analysis_id=?
            """, id);
    }

    private void writeDetails(UUID id, String content) throws Exception {
        Path directory = uploads.resolve("analysis-runs").resolve(id.toString());
        Files.createDirectories(directory);
        Files.writeString(directory.resolve("common-result.json"), content);
    }

    private static MockHttpSession session(UUID member) {
        var session = new MockHttpSession();
        session.setAttribute(CurrentMember.SESSION_MEMBER_ID, member);
        session.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 0L);
        return session;
    }
}
