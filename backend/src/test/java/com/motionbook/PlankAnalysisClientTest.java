package com.motionbook;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;

class PlankAnalysisClientTest {
    private HttpServer server;

    @AfterEach
    void stopServer() {
        if (server != null) server.stop(0);
    }

    @Test
    void retriesBusyWithTheSameAnalysisIdAndInternalKey() throws Exception {
        UUID analysisId = UUID.randomUUID();
        AtomicInteger attempts = new AtomicInteger();
        AtomicReference<String> internalKey = new AtomicReference<>();
        List<String> analysisIds = new CopyOnWriteArrayList<>();
        JsonMapper json = JsonMapper.builder().build();
        startServer(exchange -> {
            internalKey.set(exchange.getRequestHeaders().getFirst("X-Plank-Internal-Key"));
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            analysisIds.add(json.readTree(body).path("analysisId").asText());
            int attempt = attempts.incrementAndGet();
            String response = attempt == 1
                ? "{\"error\":{\"code\":\"BUSY\",\"message\":\"busy\",\"retryable\":true}}"
                : completedResponse(analysisId);
            respond(exchange, attempt == 1 ? 503 : 200, response);
        });

        var result = client(json).analyze(request(analysisId));

        assertEquals(2, attempts.get());
        assertEquals(List.of(analysisId.toString(), analysisId.toString()), analysisIds);
        assertEquals("test-internal-key", internalKey.get());
        assertEquals("COMPLETED", result.jobStatus());
        assertNull(result.score());
    }

    @Test
    void treats504AsTerminalAndDoesNotRetry() throws Exception {
        UUID analysisId = UUID.randomUUID();
        AtomicInteger attempts = new AtomicInteger();
        JsonMapper json = JsonMapper.builder().build();
        startServer(exchange -> {
            attempts.incrementAndGet();
            respond(exchange, 504, "{\"analysisId\":\"" + analysisId
                + "\",\"exerciseId\":\"PLANK\",\"analysisMode\":\"PRECISION\","
                + "\"resultKind\":\"OBSERVATION\",\"resultSchemaVersion\":1,"
                + "\"algorithmVersion\":\"plank-research-v1\",\"jobStatus\":\"FAILED\","
                + "\"score\":null,\"feedback\":[],\"error\":{\"code\":\"ANALYSIS_TIMEOUT\","
                + "\"message\":\"timeout\",\"retryable\":true},\"plankDetails\":null,\"artifacts\":[]}");
        });

        PlankAnalysisClient.Failure failure = assertThrows(
            PlankAnalysisClient.Failure.class,
            () -> client(json).analyze(request(analysisId))
        );

        assertEquals(504, failure.status());
        assertEquals("ANALYSIS_TIMEOUT", failure.code());
        assertFalse(failure.retryable());
        assertEquals(1, attempts.get());
    }

    private void startServer(com.sun.net.httpserver.HttpHandler handler) throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/internal/analyze/precision/plank/v1", handler);
        server.start();
    }

    private static void respond(com.sun.net.httpserver.HttpExchange exchange, int status, String body)
        throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        try (var output = exchange.getResponseBody()) {
            output.write(bytes);
        } finally {
            exchange.close();
        }
    }

    private PlankAnalysisClient client(JsonMapper json) {
        return new PlankAnalysisClient(
            "http://127.0.0.1:" + server.getAddress().getPort(),
            "test-internal-key",
            json
        );
    }

    private static PlankAnalysisClient.Request request(UUID analysisId) {
        UUID uploadId = UUID.randomUUID();
        UUID referenceId = UUID.randomUUID();
        return new PlankAnalysisClient.Request(
            1,
            "PLANK",
            analysisId,
            uploadId,
            new PlankAnalysisClient.SharedFile(
                "submissions/precision/" + uploadId + ".mp4", 10L, "a".repeat(64)
            ),
            new PlankAnalysisClient.ReferenceFile(
                referenceId,
                null,
                new PlankAnalysisClient.SharedFile("references/" + referenceId + ".mp4", 10L, "b".repeat(64))
            ),
            null,
            false
        );
    }

    private static String completedResponse(UUID analysisId) {
        return "{\"analysisId\":\"" + analysisId
            + "\",\"exerciseId\":\"PLANK\",\"analysisMode\":\"PRECISION\","
            + "\"resultKind\":\"OBSERVATION\",\"resultSchemaVersion\":1,"
            + "\"algorithmVersion\":\"plank-research-v1\",\"jobStatus\":\"COMPLETED\","
            + "\"score\":null,\"feedback\":[],\"error\":null,"
            + "\"plankDetails\":{\"observationStatus\":\"SUPPORTED_SET_CANDIDATES\"},"
            + "\"artifacts\":[]}";
    }
}
