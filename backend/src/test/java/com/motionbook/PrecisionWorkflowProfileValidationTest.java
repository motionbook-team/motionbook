package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.json.JsonMapper;

class PrecisionWorkflowProfileValidationTest {
    @TempDir Path root;
    private PrecisionWorkflowService service;

    @AfterEach
    void shutdown() {
        if (service != null) service.shutdown();
    }

    @Test
    void rejectsAnExistingButMalformedProfileBeforeSavingOrQueueing() throws Exception {
        UUID referenceId = UUID.randomUUID();
        UUID expertId = UUID.randomUUID();
        Path profileDirectory = Files.createDirectories(root.resolve("precision-squat-profiles"));
        Files.writeString(profileDirectory.resolve(referenceId + ".json"), "{");

        JdbcTemplate db = mock(JdbcTemplate.class);
        VideoCatalog catalog = mock(VideoCatalog.class);
        VideoFiles videos = mock(VideoFiles.class);
        when(catalog.require(referenceId)).thenReturn(new VideoCatalog.ReferenceVideo(
            referenceId, expertId, "SQUAT", "Squat reference", 0,
            "READY", false, "reference.mp4", 12.0,
            null, null, null, null, null, "SIDE"
        ));
        service = new PrecisionWorkflowService(
            db, catalog, videos, mock(PlankAnalysisClient.class), null,
            JsonMapper.builder().build(), mock(PlatformTransactionManager.class),
            root.toString(), "http://127.0.0.1:1"
        );

        ApiException error = assertThrows(
            ApiException.class,
            () -> service.submit(referenceId, mock(MultipartFile.class), UUID.randomUUID())
        );

        assertEquals(HttpStatus.CONFLICT, error.status);
        verifyNoInteractions(db, videos);
    }
}
