package com.motionbook;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class PrecisionWorkflowPlankRecoveryTest {
    @TempDir Path root;
    private PlankAnalysisClient client;
    private PrecisionWorkflowService service;
    private final JsonMapper json = JsonMapper.builder().build();

    @BeforeEach
    void setUp() {
        client = mock(PlankAnalysisClient.class);
        service = new PrecisionWorkflowService(
            mock(JdbcTemplate.class), mock(VideoCatalog.class), mock(VideoFiles.class),
            client, null, json, mock(PlatformTransactionManager.class),
            root.toString(), "http://127.0.0.1:1"
        );
    }

    @AfterEach
    void shutdown() {
        service.shutdown();
    }

    @Test
    void recoversAtomicallyPublishedResultAfterTheHttpResponseIsLost() throws Exception {
        UUID id = UUID.randomUUID();
        Path run = root.resolve("runs").resolve(id.toString());
        Files.createDirectories(run);
        var request = request(id);
        var expected = response(id);
        when(client.analyze(request)).thenThrow(
            new PlankAnalysisClient.Failure(503, "PLANK_SERVICE_UNAVAILABLE", "connection lost", false)
        );
        Thread publisher = new Thread(() -> {
            try {
                Thread.sleep(80);
                Path temporary = run.resolve("result.json.tmp");
                json.writeValue(temporary.toFile(), expected);
                Files.move(temporary, run.resolve("result.json"), StandardCopyOption.ATOMIC_MOVE);
            } catch (Exception error) {
                throw new RuntimeException(error);
            }
        });
        publisher.start();
        var actual = service.analyzePlankOrRecover(id, request);
        publisher.join();
        assertEquals(expected.analysisId(), actual.analysisId());
        assertEquals("COMPLETED", actual.jobStatus());
        assertNull(actual.score());
    }

    @Test
    void doesNotWaitOrReadWhenTheServerNeverReservedTheAnalysisId() {
        UUID id = UUID.randomUUID();
        var request = request(id);
        var failure = new PlankAnalysisClient.Failure(503, "BUSY", "busy", true);
        when(client.analyze(request)).thenThrow(failure);
        assertSame(failure, assertThrows(
            PlankAnalysisClient.Failure.class,
            () -> service.analyzePlankOrRecover(id, request)
        ));
    }

    private static PlankAnalysisClient.Request request(UUID id) {
        UUID upload = UUID.randomUUID();
        UUID reference = UUID.randomUUID();
        return new PlankAnalysisClient.Request(
            1, "PLANK", id, upload,
            new PlankAnalysisClient.SharedFile("submissions/precision/" + upload + ".mp4", 10L, "a".repeat(64)),
            new PlankAnalysisClient.ReferenceFile(reference, null,
                new PlankAnalysisClient.SharedFile("references/" + reference + ".mp4", 10L, "b".repeat(64))),
            null, false
        );
    }

    private static PlankAnalysisClient.Response response(UUID id) {
        return new PlankAnalysisClient.Response(
            id, "PLANK", "PRECISION", "OBSERVATION", 1, "plank-research-v1",
            "COMPLETED", null, List.of("관측 후보"), null,
            Map.of("observationStatus", "SUPPORTED_SET_CANDIDATES"), List.of()
        );
    }
}
