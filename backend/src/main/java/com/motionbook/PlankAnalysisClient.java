package com.motionbook;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
public class PlankAnalysisClient {
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(270);
    private static final Duration BUSY_WAIT_LIMIT = Duration.ofMinutes(4);
    private static final Duration BUSY_RETRY_DELAY = Duration.ofSeconds(2);

    public record SharedFile(String storageKey, Long sizeBytes, String sha256) {}
    public record ReferenceFile(UUID referenceId, UUID uploadId, SharedFile file) {}
    public record Request(
        int schemaVersion,
        String exerciseId,
        UUID analysisId,
        UUID uploadId,
        SharedFile userFile,
        ReferenceFile reference,
        Double goalSeconds,
        boolean render
    ) {}
    public record ErrorDetail(String code, String message, boolean retryable) {}
    public record Artifact(String key, String mediaType, long sizeBytes, String sha256) {}
    public record Response(
        UUID analysisId,
        String exerciseId,
        String analysisMode,
        String resultKind,
        int resultSchemaVersion,
        String algorithmVersion,
        String jobStatus,
        Double score,
        List<String> feedback,
        ErrorDetail error,
        Map<String, Object> plankDetails,
        List<Artifact> artifacts
    ) {}

    public static final class Failure extends RuntimeException {
        private final int status;
        private final String code;
        private final boolean retryable;

        public Failure(int status, String code, String message, boolean retryable) {
            super(message);
            this.status = status;
            this.code = code;
            this.retryable = retryable;
        }

        public int status() { return status; }
        public String code() { return code; }
        public boolean retryable() { return retryable; }
    }

    private final RestClient client;
    private final RestClient narrativeClient;
    private final String internalKey;
    private final ObjectMapper json;

    public PlankAnalysisClient(
        @Value("${motionbook.plank.base-url:http://127.0.0.1:8769}") String baseUrl,
        @Value("${motionbook.plank.internal-key:}") String internalKey,
        ObjectMapper json
    ) {
        this.internalKey = internalKey;
        this.json = json;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(REQUEST_TIMEOUT);
        this.client = RestClient.builder()
            .requestFactory(factory)
            .baseUrl(baseUrl)
            .build();
        SimpleClientHttpRequestFactory narrativeFactory = new SimpleClientHttpRequestFactory();
        narrativeFactory.setConnectTimeout(Duration.ofSeconds(2));
        narrativeFactory.setReadTimeout(Duration.ofSeconds(5));
        this.narrativeClient = RestClient.builder()
            .requestFactory(narrativeFactory)
            .baseUrl(baseUrl)
            .build();
    }

    Map<String, Object> narrative(UUID analysisId, String view) {
        if (internalKey == null || internalKey.isBlank()) {
            return Map.of("status", "ABSENT");
        }
        try {
            Map<String, Object> response = narrativeClient.get()
                .uri(builder -> builder.path("/internal/analyses/{id}/plank-narrative/v1")
                    .queryParam("view", view).build(analysisId))
                .header("X-Plank-Internal-Key", internalKey)
                .retrieve()
                .body(new ParameterizedTypeReference<Map<String, Object>>() {});
            return response == null ? Map.of("status", "FAILED") : response;
        } catch (RestClientResponseException error) {
            return Map.of("status", error.getStatusCode().value() == 404 ? "ABSENT" : "FAILED");
        } catch (RestClientException error) {
            return Map.of("status", "FAILED");
        }
    }

    public Response analyze(Request request) {
        if (internalKey == null || internalKey.isBlank()) {
            throw new Failure(503, "PLANK_SERVICE_NOT_CONFIGURED",
                "PLANK 분석 서비스 인증 설정이 없습니다.", false);
        }

        Instant busyDeadline = Instant.now().plus(BUSY_WAIT_LIMIT);
        while (true) {
            try {
                Response response = client.post()
                    .uri("/internal/analyze/precision/plank/v1")
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("X-Plank-Internal-Key", internalKey)
                    .body(request)
                    .retrieve()
                    .body(Response.class);
                if (response == null) {
                    throw new Failure(502, "PLANK_EMPTY_RESPONSE",
                        "PLANK 분석 서비스가 빈 응답을 반환했습니다.", false);
                }
                return response;
            } catch (RestClientResponseException error) {
                ErrorDetail detail = readError(error);
                if (error.getStatusCode().value() == 503
                    && "BUSY".equals(detail.code())
                    && detail.retryable()
                    && Instant.now().isBefore(busyDeadline)) {
                    waitBeforeRetry();
                    continue;
                }
                throw new Failure(error.getStatusCode().value(), detail.code(),
                    detail.message(), false);
            } catch (RestClientException error) {
                throw new Failure(503, "PLANK_SERVICE_UNAVAILABLE",
                    "PLANK 분석 서비스에 연결할 수 없습니다.", false);
            }
        }
    }

    private ErrorDetail readError(RestClientResponseException error) {
        try {
            JsonNode body = json.readTree(error.getResponseBodyAsString());
            JsonNode nested = body == null ? null : body.path("error");
            JsonNode source = nested != null && nested.isObject() ? nested : body;
            String code = source == null ? "" : source.path("code").asText("");
            String message = source == null ? "" : source.path("message").asText("");
            boolean retryable = source != null && source.path("retryable").asBoolean(false);
            return new ErrorDetail(
                code.isBlank() ? "PLANK_SERVICE_ERROR" : code,
                message.isBlank() ? "PLANK 분석 서비스에서 오류가 발생했습니다." : message,
                retryable
            );
        } catch (RuntimeException ignored) {
            return new ErrorDetail("PLANK_SERVICE_ERROR",
                "PLANK 분석 서비스에서 오류가 발생했습니다.", false);
        }
    }

    private void waitBeforeRetry() {
        try {
            Thread.sleep(BUSY_RETRY_DELAY.toMillis());
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new Failure(503, "PLANK_BUSY_WAIT_INTERRUPTED",
                "PLANK 분석 대기 중 작업이 중단되었습니다.", false);
        }
    }
}
