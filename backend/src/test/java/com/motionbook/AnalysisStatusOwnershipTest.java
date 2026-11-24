package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.transaction.PlatformTransactionManager;
import tools.jackson.databind.ObjectMapper;

class AnalysisStatusOwnershipTest {
    private JdbcTemplate db;
    private AnalysisWorkflowService service;
    private final UUID alice = UUID.randomUUID();
    private final UUID bob = UUID.randomUUID();
    private final UUID aliceJob = UUID.randomUUID();
    private final UUID bobJob = UUID.randomUUID();
    private final UUID demoJob = UUID.randomUUID();

    @BeforeEach
    void setup() {
        var ds = new DriverManagerDataSource("jdbc:h2:mem:ownership_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1", "sa", "");
        db = new JdbcTemplate(ds);
        db.execute("""
            CREATE TABLE analysis_jobs (
                analysis_id UUID PRIMARY KEY, user_id UUID, status VARCHAR(20),
                analysis_mode VARCHAR(30), error_code VARCHAR(64), error_message VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                started_at TIMESTAMP, finished_at TIMESTAMP
            )
            """);
        db.update("INSERT INTO analysis_jobs (analysis_id,user_id,status,analysis_mode) VALUES (?,?,'QUEUED','COMMON_COMPARISON')", aliceJob, alice);
        db.update("INSERT INTO analysis_jobs (analysis_id,user_id,status,analysis_mode) VALUES (?,?,'COMPLETED','PRECISION')", bobJob, bob);
        db.update("INSERT INTO analysis_jobs (analysis_id,user_id,status,analysis_mode) VALUES (?,NULL,'QUEUED','MODEL_INFERENCE')", demoJob);
        service = new AnalysisWorkflowService(db, mock(VideoCatalog.class), mock(VideoFiles.class),
            mock(ObjectMapper.class), mock(ObjectProvider.class),
            mock(PlatformTransactionManager.class), "uploads", "http://127.0.0.1:8000");
    }

    @AfterEach void cleanup() { service.shutdown(); }

    @Test
    void memberCanReadOwnJobButNotOtherMembersOrAnonymousStudioJobs() {
        assertEquals(aliceJob, service.status(aliceJob, alice).analysisId());
        assertEquals(bobJob, service.status(bobJob, bob).analysisId());
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ApiException.class,
            () -> service.status(bobJob, alice)).status);
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ApiException.class,
            () -> service.status(demoJob, alice)).status);
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ApiException.class,
            () -> service.status(UUID.randomUUID(), alice)).status);
    }

    @Test
    void publicStudioStatusReadsOnlyAnonymousModelInferenceJobs() {
        assertEquals(demoJob, service.studioStatus(demoJob).analysisId());
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ApiException.class,
            () -> service.studioStatus(aliceJob)).status);
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ApiException.class,
            () -> service.studioStatus(bobJob)).status);
    }
}
