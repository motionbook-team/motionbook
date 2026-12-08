package com.motionbook;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Gemini video classification is a recommendation only.
 * It never approves or publishes a reference video.
 */
@Service
public class GeminiExerciseClassifier {
    private static final Logger LOG = LoggerFactory.getLogger(GeminiExerciseClassifier.class);
    private static final String API = "https://generativelanguage.googleapis.com";
    private static final Set<String> KNOWN_FAMILIES = Set.of("SQUAT", "PUSHUP", "PLANK");
    private final JdbcTemplate db;
    private final ObjectMapper mapper;
    private final ExerciseVectorService vectors;
    private final VideoCatalog catalog;
    private final VideoFiles files;
    private final HttpClient http;
    private final String apiKey;
    private final String model;
    private final ThreadPoolExecutor workers = new ThreadPoolExecutor(
        2, 2, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(16),
        task -> {
            Thread thread = new Thread(task, "motionbook-gemini");
            thread.setDaemon(true);
            return thread;
        }
    );

    public GeminiExerciseClassifier(
        JdbcTemplate db,
        ObjectMapper mapper,
        ExerciseVectorService vectors,
        VideoCatalog catalog,
        VideoFiles files,
        @Value("${motionbook.gemini.api-key:}") String apiKey,
        @Value("${motionbook.gemini.model:gemini-3.8-flash}") String model
    ) {
        this.db = db;
        this.mapper = mapper;
        this.vectors = vectors;
        this.catalog = catalog;
        this.files = files;
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.model = model == null || model.isBlank() ? "gemini-3.8-flash" : model.trim();
        this.http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(20))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();
    }

    // Resume only explicit admin requests interrupted by a server restart.
    // Completed suggestions are deliberately not run again.
    @EventListener(ApplicationReadyEvent.class)
    public void resumeInterruptedSuggestions() {
        record Backlog(UUID id, String rawName, String title, String description,
                       String keyPoints, String filmingGuide) {}
        java.util.List<Backlog> unfinished = db.query("""
            SELECT c.reference_id, c.classification_raw_exercise_name AS raw_exercise_name,
                   c.title, c.description, c.key_points, c.filming_guide
            FROM reference_videos c
            WHERE c.classification_review_status <> 'CLASSIFIED'
              AND c.classification_ai_status = 'PROCESSING'
              AND c.hidden = FALSE
            ORDER BY c.created_at ASC
            LIMIT 18
            """, (rs, index) -> new Backlog(
                rs.getObject("reference_id", UUID.class),
                rs.getString("raw_exercise_name"), rs.getString("title"),
                rs.getString("description"), rs.getString("key_points"),
                rs.getString("filming_guide")));
        for (Backlog item : unfinished) {
            try {
                submit(item.id(), files.find(item.id(), "references"), item.rawName(),
                    item.title(), item.description(), item.keyPoints(), item.filmingGuide());
            } catch (RuntimeException error) {
                LOG.error("Could not resume interrupted admin classification suggestion for {}", item.id(), error);
            }
        }
        if (!unfinished.isEmpty()) {
            LOG.info("Queued {} interrupted admin classification suggestions", unfinished.size());
        }
    }

    public void submit(UUID referenceId, Path video, String exerciseName,
                       String title, String description, String keyPoints, String filmingGuide) {
        if (apiKey.isBlank()) {
            markFailed(referenceId, "GEMINI_API_KEY가 서버에 전달되지 않았습니다. run-dev.cmd로 다시 실행해 주세요.");
            return;
        }
        int changed = db.update("""
            UPDATE reference_videos
            SET classification_ai_status = 'PROCESSING', classification_ai_error = NULL,
                classification_ai_analyzed_at = NULL, classification_ai_family_code = NULL,
                classification_ai_new_family_name = NULL, classification_ai_exercise_name = NULL,
                classification_ai_equipment = NULL, classification_ai_confidence = NULL,
                classification_ai_visual_evidence = NULL, classification_ai_movement_summary = NULL,
                classification_ai_model = NULL, classification_updated_at = now()
            WHERE reference_id = ?
            """, referenceId);
        if (changed == 0) {
            LOG.warn("Gemini classification skipped; review row missing for {}", referenceId);
            return;
        }
        try {
            workers.submit(() -> classify(referenceId, video, exerciseName, title,
                description, keyPoints, filmingGuide));
        } catch (RuntimeException error) {
            markFailed(referenceId, "Gemini 분석 작업을 시작하지 못했습니다.");
            LOG.warn("Could not queue Gemini classification for {}", referenceId, error);
        }
    }

    private void classify(UUID referenceId, Path video, String exerciseName,
                          String title, String description, String keyPoints, String filmingGuide) {
        String remoteName = null;
        try {
            if (!Files.isRegularFile(video)) throw new IOException("업로드된 원본 영상을 찾을 수 없습니다.");
            String mimeType = mimeType(video);
            double duration = catalog.require(referenceId).durationSeconds();
            String classifiedContext = vectors.contextForClassification(referenceId, video, duration);
            JsonNode result;
            if (Files.size(video) <= 12_000_000L) {
                result = analyzeInline(video, mimeType, exerciseName, title,
                    description, keyPoints, filmingGuide, classifiedContext);
            } else {
                JsonNode uploaded = upload(video, mimeType, referenceId);
                JsonNode file = uploaded.path("file");
                remoteName = file.path("name").asText("");
                String uri = file.path("uri").asText("");
                if (!remoteName.startsWith("files/") || uri.isBlank()) {
                    throw new IOException("Gemini 파일 업로드 응답이 올바르지 않습니다.");
                }
                awaitVideoReady(remoteName);
                result = analyze(uri, mimeType, exerciseName, title,
                    description, keyPoints, filmingGuide, classifiedContext);
            }
            saveResult(referenceId, result);
            vectors.ensureClassificationIndexedAsync(referenceId, video,
                result.path("exerciseName").asText(""), result.path("movementSummary").asText(""),
                duration);
            LOG.info("Gemini classification completed for {} using {}", referenceId, model);
        } catch (Exception error) {
            String message = safeMessage(error);
            markFailed(referenceId, message);
            LOG.warn("Gemini classification failed for {}: {}", referenceId, message);
        } finally {
            if (remoteName != null && remoteName.startsWith("files/")) deleteRemoteFile(remoteName);
        }
    }

    private JsonNode upload(Path video, String mimeType, UUID referenceId)
        throws IOException, InterruptedException {
        long size = Files.size(video);
        ObjectNode display = mapper.createObjectNode();
        display.putObject("file").put("display_name", "motionbook-reference-" + referenceId);
        HttpRequest start = HttpRequest.newBuilder(URI.create(API + "/upload/v1beta/files"))
            .timeout(Duration.ofSeconds(30))
            .header("x-goog-api-key", apiKey)
            .header("X-Goog-Upload-Protocol", "resumable")
            .header("X-Goog-Upload-Command", "start")
            .header("X-Goog-Upload-Header-Content-Length", Long.toString(size))
            .header("X-Goog-Upload-Header-Content-Type", mimeType)
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(display.toString()))
            .build();
        HttpResponse<String> startResponse = send(start);
        String uploadUrl = startResponse.headers().firstValue("x-goog-upload-url").orElse("");
        if (uploadUrl.isBlank()) throw new IOException("Gemini 파일 업로드 주소를 받지 못했습니다.");

        HttpRequest finish = HttpRequest.newBuilder(URI.create(uploadUrl))
            .timeout(Duration.ofMinutes(5))
            .header("X-Goog-Upload-Offset", "0")
            .header("X-Goog-Upload-Command", "upload, finalize")
            .header("Content-Type", mimeType)
            .POST(HttpRequest.BodyPublishers.ofFile(video))
            .build();
        HttpResponse<String> response = send(finish);
        return mapper.readTree(response.body());
    }

    private void awaitVideoReady(String fileName) throws IOException, InterruptedException {
        String encodedName = fileName.replace(" ", "%20");
        for (int attempt = 0; attempt < 48; attempt++) {
            HttpRequest request = HttpRequest.newBuilder(
                    URI.create(API + "/v1beta/" + encodedName))
                .timeout(Duration.ofSeconds(25))
                .header("x-goog-api-key", apiKey)
                .GET().build();
            JsonNode status = mapper.readTree(send(request).body());
            String state = status.path("state").asText(
                status.path("file").path("state").asText(""));
            if ("ACTIVE".equals(state)) return;
            if ("FAILED".equals(state)) throw new IOException("Gemini가 영상을 처리하지 못했습니다.");
            TimeUnit.SECONDS.sleep(5);
        }
        throw new IOException("Gemini 영상 준비 시간이 초과됐습니다.");
    }

    private JsonNode analyzeInline(Path video, String mimeType, String exerciseName,
                                   String title, String description, String keyPoints,
                                   String filmingGuide, String classifiedContext)
        throws IOException, InterruptedException {
        ObjectNode part = mapper.createObjectNode();
        ObjectNode inline = part.putObject("inline_data");
        inline.put("mime_type", mimeType);
        inline.put("data", java.util.Base64.getEncoder().encodeToString(Files.readAllBytes(video)));
        return generate(part, exerciseName, title, description, keyPoints, filmingGuide,
            classifiedContext);
    }

    private JsonNode analyze(String uri, String mimeType, String exerciseName,
                             String title, String description, String keyPoints,
                             String filmingGuide, String classifiedContext)
        throws IOException, InterruptedException {
        ObjectNode part = mapper.createObjectNode();
        ObjectNode file = part.putObject("file_data");
        file.put("file_uri", uri);
        file.put("mime_type", mimeType);
        return generate(part, exerciseName, title, description, keyPoints, filmingGuide,
            classifiedContext);
    }

    private JsonNode generate(ObjectNode videoPart, String exerciseName,
                              String title, String description, String keyPoints,
                              String filmingGuide, String classifiedContext)
        throws IOException, InterruptedException {
        ObjectNode requestBody = mapper.createObjectNode();
        ObjectNode content = requestBody.putArray("contents").addObject();
        ArrayNode parts = content.putArray("parts");
        parts.add(videoPart);
        parts.addObject().put("text", buildPrompt(exerciseName, title, description,
            keyPoints, filmingGuide) + "\n" + classifiedContext);
        ObjectNode config = requestBody.putObject("generationConfig");
        config.put("responseMimeType", "application/json");
        config.set("responseSchema", responseSchema());

        HttpRequest request = HttpRequest.newBuilder(
                URI.create(API + "/v1beta/models/" + model + ":generateContent"))
            .timeout(Duration.ofMinutes(3))
            .header("x-goog-api-key", apiKey)
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(requestBody.toString()))
            .build();
        JsonNode response = mapper.readTree(send(request).body());
        for (JsonNode candidate : response.path("candidates")) {
            for (JsonNode part : candidate.path("content").path("parts")) {
                String value = part.path("text").asText("");
                if (!value.isBlank()) return mapper.readTree(value);
            }
        }
        throw new IOException("Gemini가 운동 분류 결과를 반환하지 않았습니다.");
    }

    private ObjectNode responseSchema() {
        ObjectNode schema = mapper.createObjectNode();
        schema.put("type", "object");
        ObjectNode properties = schema.putObject("properties");

        ObjectNode family = properties.putObject("exerciseFamily");
        family.put("type", "string");
        ArrayNode familyValues = family.putArray("enum");
        familyValues.add("SQUAT").add("PUSHUP").add("PLANK").add("NEW").add("UNKNOWN");

        properties.putObject("newFamilyName").put("type", "string");

        properties.putObject("exerciseName").put("type", "string");
        properties.putObject("equipment").put("type", "string");
        ObjectNode confidence = properties.putObject("confidence");
        confidence.put("type", "number");
        confidence.put("minimum", 0);
        confidence.put("maximum", 1);
        properties.putObject("visualEvidence").put("type", "string");
        properties.putObject("movementSummary").put("type", "string");

        ArrayNode required = schema.putArray("required");
        required.add("exerciseFamily").add("newFamilyName").add("exerciseName")
            .add("equipment").add("confidence").add("visualEvidence").add("movementSummary");
        return schema;
    }

    private String buildPrompt(String exerciseName, String title, String description,
                               String keyPoints, String filmingGuide) {
        return """
            당신은 운동 동작 영상 분류기입니다. 영상에서 실제로 반복되는 움직임을 보고 운동을 분류하세요.
            전문가 입력명과 제목은 참고 정보일 뿐이며, 영상과 다르면 영상의 움직임을 우선하세요.
            기존 운동군 코드는 SQUAT(스쿼트), PUSHUP(푸시업), PLANK(플랭크)입니다.
            이 세 운동군에 속하지 않는 다른 운동을 명확히 식별하면 exerciseFamily를 NEW로 하고
            newFamilyName에 새로운 상위 운동군 이름을 한국어로 적으세요.
            NEW가 아니면 newFamilyName은 빈 문자열로 반환하세요.
            동작을 확실히 식별할 수 없으면 UNKNOWN으로 답하세요. 억지로 기존 운동군에 끼워 맞추지 마세요.
            exerciseName은 맨몸 스쿼트, 고블릿 스쿼트처럼 구체적인 한국어 운동명으로 적으세요.
            equipment에는 영상에서 실제로 확인되는 기구만 적으세요. 보이지 않는 중량이나 기구를 추측하지 마세요.
            confidence는 모델 자체 판단 점수(0~1)이며 검증된 통계 확률이 아닙니다.
            visualEvidence에는 영상에서 분류 근거가 된 모습, movementSummary에는 반복 동작의 특징을 간결하게 적으세요.
            동작이 여러 개면 가장 길게 반복되는 주요 운동을 분류하세요.
            반드시 지정된 JSON 형식으로만 답하세요.

            전문가 입력 운동명: %s
            영상 제목: %s
            전문가 설명: %s
            핵심 포인트: %s
            촬영 가이드: %s
            """.formatted(clean(exerciseName), clean(title), clean(description),
                clean(keyPoints), clean(filmingGuide));
    }

    private void saveResult(UUID referenceId, JsonNode result) {
        String family = result.path("exerciseFamily").asText("UNKNOWN")
            .trim().toUpperCase(Locale.ROOT);
        if (!KNOWN_FAMILIES.contains(family) && !"NEW".equals(family)) family = "UNKNOWN";

        String newFamilyName = trimToNull(result.path("newFamilyName").asText(null), 80);
        if ("NEW".equals(family) && newFamilyName == null) family = "UNKNOWN";
        String exerciseName = trimToNull(result.path("exerciseName").asText(null), 80);
        if (exerciseName == null) family = "UNKNOWN";
        String equipment = trimToNull(result.path("equipment").asText(null), 80);
        String evidence = trimToNull(result.path("visualEvidence").asText(null), 1000);
        String summary = trimToNull(result.path("movementSummary").asText(null), 1500);
        double confidence = result.path("confidence").asDouble(-1);
        if (!Double.isFinite(confidence) || confidence < 0 || confidence > 1) confidence = 0;

        String familyCode = KNOWN_FAMILIES.contains(family) ? family : null;
        db.update("""
            UPDATE reference_videos
            SET classification_ai_status = 'COMPLETED', classification_ai_family_code = ?,
                classification_ai_new_family_name = ?, classification_ai_exercise_name = ?,
                classification_ai_equipment = ?, classification_ai_confidence = ?,
                classification_ai_visual_evidence = ?, classification_ai_movement_summary = ?,
                classification_ai_model = ?, classification_ai_error = NULL,
                classification_ai_analyzed_at = now(), classification_updated_at = now()
            WHERE reference_id = ?
            """, familyCode, "NEW".equals(family) ? newFamilyName : null,
            exerciseName, equipment, BigDecimal.valueOf(confidence),
            evidence, summary, model, referenceId);
    }

    private HttpResponse<String> send(HttpRequest request) throws IOException, InterruptedException {
        HttpResponse<String> response = null;
        for (int attempt = 0; attempt < 4; attempt++) {
            try {
                response = http.send(request,
                    HttpResponse.BodyHandlers.ofString(java.nio.charset.StandardCharsets.UTF_8));
            } catch (java.net.http.HttpTimeoutException timeout) {
                if (attempt == 3) {
                    throw new IOException("Gemini 응답 시간 초과: 자동 재시도 3회 후에도 응답이 없습니다.", timeout);
                }
                long delay = 2000L << attempt;
                LOG.warn("Gemini request timed out, retry {}/3 after {}ms", attempt + 1, delay);
                TimeUnit.MILLISECONDS.sleep(delay);
                continue;
            }
            int code = response.statusCode();
            if (code >= 200 && code < 300) return response;
            if ((code != 429 && code != 503 && code != 502 && code != 504) || attempt == 3) break;
            long delay = (long) (2000 * Math.pow(2, attempt));
            LOG.warn("Gemini temporarily unavailable (HTTP {}), retry {}/3 after {}ms",
                code, attempt + 1, delay);
            TimeUnit.MILLISECONDS.sleep(delay);
        }
        String detail = response.body() == null ? "" : response.body().replaceAll("\\s+", " ");
        if (detail.length() > 240) detail = detail.substring(0, 240);
        throw new IOException("Gemini API 오류 (" + response.statusCode() + ")" +
            (detail.isBlank() ? "" : ": " + detail));
    }

    private void deleteRemoteFile(String fileName) {
        try {
            HttpRequest request = HttpRequest.newBuilder(
                    URI.create(API + "/v1beta/" + fileName))
                .timeout(Duration.ofSeconds(15))
                .header("x-goog-api-key", apiKey)
                .DELETE().build();
            http.send(request, HttpResponse.BodyHandlers.discarding());
        } catch (Exception error) {
            LOG.debug("Could not remove temporary Gemini file {}", fileName);
        }
    }

    private void markFailed(UUID referenceId, String message) {
        try {
            db.update("""
                UPDATE reference_videos
                SET classification_ai_status = 'FAILED', classification_ai_error = ?,
                    classification_ai_analyzed_at = now(), classification_updated_at = now()
                WHERE reference_id = ?
                """, trimToNull(message, 500), referenceId);
        } catch (Exception databaseError) {
            LOG.warn("Could not persist Gemini failure state for {}", referenceId);
        }
    }

    private static String mimeType(Path path) throws IOException {
        String name = path.getFileName().toString().toLowerCase(Locale.ROOT);
        if (name.endsWith(".mp4")) return "video/mp4";
        if (name.endsWith(".mov")) return "video/quicktime";
        if (name.endsWith(".webm")) return "video/webm";
        throw new IOException("지원하지 않는 영상 형식입니다.");
    }

    private static String clean(String value) {
        if (value == null || value.isBlank()) return "없음";
        return value.strip().replaceAll("[\\r\\n]+", " ");
    }

    private static String trimToNull(String value, int max) {
        if (value == null || value.isBlank()) return null;
        String trimmed = value.strip();
        return trimmed.length() <= max ? trimmed : trimmed.substring(0, max);
    }

    private static String safeMessage(Exception error) {
        String message = error.getMessage();
        if (message == null || message.isBlank()) return "Gemini 영상 분류에 실패했습니다.";
        return message.length() <= 500 ? message : message.substring(0, 500);
    }

    @PreDestroy
    public void shutdown() {
        workers.shutdownNow();
    }
}
