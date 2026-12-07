package com.motionbook;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.verifyNoInteractions;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.ObjectMapper;

class AnalysisUserIdPersistenceTest {
    @TempDir Path tempDir;

    private JdbcTemplate db;
    private VideoCatalog catalog;
    private VideoFiles videos;
    private AnalysisWorkflowService common;
    private PrecisionWorkflowService precision;

    @BeforeEach
    void setUp() {
        var source = new DriverManagerDataSource(
            "jdbc:h2:mem:analysis_user_" + UUID.randomUUID() + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
            "sa", ""
        );
        db = new JdbcTemplate(source);
        db.execute("""
            CREATE TABLE user_video_uploads (
                upload_id UUID PRIMARY KEY,
                exercise_id VARCHAR(100),
                original_file_name VARCHAR(255),
                duration_seconds DOUBLE PRECISION
            )
            """);
        db.execute("""
            CREATE TABLE analysis_jobs (
                analysis_id UUID PRIMARY KEY,
                reference_id UUID,
                upload_id UUID,
                user_id UUID,
                status VARCHAR(20) NOT NULL,
                analysis_mode VARCHAR(30) NOT NULL DEFAULT 'COMMON_COMPARISON',
                error_code VARCHAR(64),
                error_message VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                started_at TIMESTAMP,
                finished_at TIMESTAMP,
                attempt_count INTEGER NOT NULL DEFAULT 0
            )
            """);
        catalog = mock(VideoCatalog.class);
        videos = mock(VideoFiles.class);
    }

    @AfterEach
    void shutDownWorkers() {
        if (common != null) common.shutdown();
        if (precision != null) precision.shutdown();
    }

    @Test
    void commonAnalysisRejectsSquatWithoutChangingExistingHistory() {
        UUID referenceId = UUID.randomUUID();
        UUID oldAnalysisId = UUID.randomUUID();
        UUID memberId = UUID.randomUUID();
        db.update("""
            INSERT INTO analysis_jobs (analysis_id, reference_id, user_id, status, analysis_mode)
            VALUES (?, ?, ?, 'COMPLETED', 'COMMON_COMPARISON')
            """, oldAnalysisId, referenceId, memberId);
        when(catalog.require(referenceId)).thenReturn(reference(referenceId, "SQUAT"));

        common = new AnalysisWorkflowService(
            db, catalog, videos, mock(ObjectMapper.class),
            mock(ObjectProvider.class), new DataSourceTransactionManager(db.getDataSource()),
            tempDir.toString(), "http://127.0.0.1:1"
        );

        ApiException error = assertThrows(ApiException.class,
            () -> common.submit(referenceId, mock(MultipartFile.class), memberId));

        assertEquals(org.springframework.http.HttpStatus.CONFLICT, error.status);
        assertEquals("SQUAT 공통 분석은 지원하지 않습니다. 스쿼트 정밀 분석을 이용해 주세요.", error.getMessage());
        verifyNoInteractions(videos);
        assertEquals(1, db.queryForObject("SELECT COUNT(*) FROM analysis_jobs", Integer.class));
        assertEquals("COMPLETED", db.queryForObject(
            "SELECT status FROM analysis_jobs WHERE analysis_id = ?", String.class, oldAnalysisId));
    }
    @Test
    void commonAnalysisPersistsTheAuthenticatedMemberUuid() throws Exception {
        UUID referenceId = UUID.randomUUID();
        UUID memberId = UUID.randomUUID();
        Path root = tempDir.resolve("common");
        Path profile = root.resolve("profiles").resolve(referenceId + ".json");
        Files.createDirectories(profile.getParent());
        Files.writeString(profile, "{}");
        Path referenceFile = Files.createFile(root.resolve("reference.mp4"));
        when(catalog.require(referenceId)).thenReturn(reference(referenceId));
        when(videos.find(referenceId, "references")).thenReturn(referenceFile);
        var video = mock(MultipartFile.class);
        when(videos.save(eq(video), any(UUID.class), eq("submissions/common"))).thenAnswer(call -> {
            UUID uploadId = call.getArgument(1);
            when(videos.find(uploadId, "submissions/common")).thenReturn(root.resolve("member.mp4"));
            return new VideoFiles.Saved(root.resolve("member.mp4"), "member.mp4", 4.0);
        });

        common = new AnalysisWorkflowService(
            db, catalog, videos, mock(ObjectMapper.class),
            mock(ObjectProvider.class), new DataSourceTransactionManager(db.getDataSource()),
            root.toString(), "http://127.0.0.1:1"
        );

        var submission = common.submit(referenceId, video, memberId);

        assertEquals(memberId, db.queryForObject(
            "SELECT user_id FROM analysis_jobs WHERE analysis_id = ?", UUID.class, submission.analysisId()
        ));
        assertEquals("COMMON_COMPARISON", db.queryForObject(
            "SELECT analysis_mode FROM analysis_jobs WHERE analysis_id = ?", String.class, submission.analysisId()
        ));
    }

    @Test
    void precisionAnalysisPersistsTheAuthenticatedMemberUuid() throws Exception {
        UUID referenceId = UUID.randomUUID();
        UUID memberId = UUID.randomUUID();
        Path root = tempDir.resolve("precision");
        Files.createDirectories(root);
        Path referenceFile = Files.createFile(root.resolve("reference.mp4"));
        when(catalog.require(referenceId)).thenReturn(reference(referenceId));
        when(videos.find(referenceId, "references")).thenReturn(referenceFile);
        var video = mock(MultipartFile.class);
        when(videos.save(eq(video), any(UUID.class), eq("submissions/precision"))).thenAnswer(call -> {
            UUID uploadId = call.getArgument(1);
            when(videos.find(uploadId, "submissions/precision")).thenReturn(root.resolve("member.mp4"));
            return new VideoFiles.Saved(root.resolve("member.mp4"), "member.mp4", 4.0);
        });

        precision = new PrecisionWorkflowService(
            db, catalog, videos, mock(PlankAnalysisClient.class),
            mock(ObjectProvider.class), mock(ObjectMapper.class),
            new DataSourceTransactionManager(db.getDataSource()), root.toString(), "http://127.0.0.1:1"
        );

        var submission = precision.submit(referenceId, video, memberId);

        assertEquals(memberId, db.queryForObject(
            "SELECT user_id FROM analysis_jobs WHERE analysis_id = ?", UUID.class, submission.analysisId()
        ));
        assertEquals("PRECISION", db.queryForObject(
            "SELECT analysis_mode FROM analysis_jobs WHERE analysis_id = ?", String.class, submission.analysisId()
        ));
    }

    private VideoCatalog.ReferenceVideo reference(UUID id) {
        return reference(id, "PUSHUP");
    }

    private VideoCatalog.ReferenceVideo reference(UUID id, String exerciseId) {
        return new VideoCatalog.ReferenceVideo(
            id, UUID.randomUUID(), exerciseId, "Reference", 0, "READY", false,
            "reference.mp4", 10.0, null, null, null, null, null, "SIDE", "FREE", "PUBLISHED"
        );
    }
}
