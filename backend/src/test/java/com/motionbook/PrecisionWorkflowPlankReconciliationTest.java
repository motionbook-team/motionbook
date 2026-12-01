package com.motionbook;

import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class PrecisionWorkflowPlankReconciliationTest {
    @TempDir Path root;

    @Test
    void lostHttpResponseReconcilesPublishedObservationAndCompletesSpringJob() throws Exception {
        UUID id = UUID.randomUUID();
        UUID referenceId = UUID.randomUUID();
        UUID uploadId = UUID.randomUUID();
        Path userFile = root.resolve("submissions/precision").resolve(uploadId + ".mp4");
        Path referenceFile = root.resolve("references").resolve(referenceId + ".mp4");
        Files.createDirectories(userFile.getParent());
        Files.createDirectories(referenceFile.getParent());
        Files.write(userFile, new byte[] {1, 2, 3});
        Files.write(referenceFile, new byte[] {4, 5, 6});

        Path runDirectory = root.resolve("runs").resolve(id.toString());
        Files.createDirectories(runDirectory);

        var artifacts = List.of(
            new PlankAnalysisClient.Artifact("SETS", "text/csv", 10, "a".repeat(64)),
            new PlankAnalysisClient.Artifact("REFERENCE_DEFINITIONS", "text/csv", 10, "b".repeat(64)),
            new PlankAnalysisClient.Artifact("EVENT_CANDIDATES", "text/csv", 10, "c".repeat(64)),
            new PlankAnalysisClient.Artifact("SUPPORT_TIMELINE", "text/csv", 10, "d".repeat(64)),
            new PlankAnalysisClient.Artifact("FEATURE_TIMELINE", "text/csv", 10, "e".repeat(64))
        );
        var expected = new PlankAnalysisClient.Response(
            id, "PLANK", "PRECISION", "OBSERVATION", 1, "plank-research-v1",
            "NOT_COMPARABLE", null, List.of("관측 근거 부족"), null,
            Map.of("observationStatus", "INSUFFICIENT_OBSERVATION"), artifacts
        );

        PlankAnalysisClient client = mock(PlankAnalysisClient.class);
        when(client.analyze(any())).thenThrow(
            new PlankAnalysisClient.Failure(503, "PLANK_SERVICE_UNAVAILABLE", "response lost", false)
        );

        JdbcTemplate db = mock(JdbcTemplate.class);
        List<String> statements = new ArrayList<>();
        doAnswer(invocation -> {
            statements.add(invocation.getArgument(0));
            return 1;
        }).when(db).update(anyString(), any(Object[].class));

        VideoFiles videos = mock(VideoFiles.class);
        when(videos.find(uploadId, "submissions/precision")).thenReturn(userFile);
        when(videos.find(referenceId, "references")).thenReturn(referenceFile);

        AnalysisResultStorage writer = mock(AnalysisResultStorage.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<AnalysisResultStorage> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(writer);

        PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
        when(manager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        doNothing().when(manager).commit(any());
        doNothing().when(manager).rollback(any());

        var json = JsonMapper.builder().build();
        PrecisionWorkflowService service = new PrecisionWorkflowService(
            db, mock(VideoCatalog.class), videos, client, provider, json, manager,
            root.toString(), "http://127.0.0.1:1"
        );
        try {
            Thread publisher = new Thread(() -> {
                try {
                    Thread.sleep(80);
                    json.writeValue(runDirectory.resolve("result.json").toFile(), expected);
                } catch (Exception error) {
                    throw new RuntimeException(error);
                }
            });
            publisher.start();

            Method execute = PrecisionWorkflowService.class.getDeclaredMethod(
                "execute", UUID.class, UUID.class, UUID.class, String.class, Path.class
            );
            execute.setAccessible(true);
            execute.invoke(service, id, referenceId, uploadId, "PLANK", null);
            publisher.join();

            verify(writer).save(argThat(payload ->
                payload.analysisId().equals(id)
                    && "PLANK".equals(payload.exerciseId())
                    && payload.score() == null
                    && "OBSERVATION".equals(payload.resultKind())
                    && payload.artifacts().size() == 5
            ));
            assertTrue(statements.stream().anyMatch(sql -> sql.contains("SET status = 'EXTRACTING'")));
            assertTrue(statements.stream().anyMatch(sql -> sql.contains("SET status = 'COMPARING'")));
            verify(db).update(contains("SET status = ?"), eq("NOT_COMPARABLE"), eq(id));
        } finally {
            service.shutdown();
        }
    }
}
