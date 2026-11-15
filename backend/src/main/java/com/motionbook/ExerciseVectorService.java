package com.motionbook;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Movement similarity retrieval. Never treats an AI suggestion as ground truth.
 * Uses 768-dimensional Gemini Embedding 2 for video; text descriptions are a
 * clearly identified fallback for videos over the provider's inline limits.
 */
@Service
public class ExerciseVectorService {
    private static final Logger LOG = LoggerFactory.getLogger(ExerciseVectorService.class);
    private static final int DIMENSIONS = 768;
    private static final long MAX_INLINE_BYTES = 12_000_000L;
    private static final double MAX_VIDEO_SECONDS = 120;
    private final JdbcTemplate db;
    private final ObjectMapper mapper;
    private final HttpClient client = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(20)).build();
    private final ThreadPoolExecutor workers = new ThreadPoolExecutor(
        2, 2, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(32),
        task -> {
            Thread thread = new Thread(task, "motionbook-embedding");
            thread.setDaemon(true);
            return thread;
        }
    );
    private final String apiKey;
    private final String model;

    public record SimilarCase(UUID referenceId, String title, String exerciseName,
                              String familyCode, double similarity, String sourceKind) {}
    public record SimilarityView(String status, String error, String sourceKind,
                                 String model, List<SimilarCase> matches) {}

    public ExerciseVectorService(
        JdbcTemplate db,
        ObjectMapper mapper,
        @Value("${motionbook.gemini.api-key:}") String apiKey,
        @Value("${motionbook.embedding.model:gemini-embedding-2}") String model
    ) {
        this.db = db;
        this.mapper = mapper;
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.model = model == null || model.isBlank() ? "gemini-embedding-2" : model.trim();
    }

    @PostConstruct
    void recoverInterrupted() {
        db.update("""
            UPDATE reference_motion_embeddings
            SET embedding_status = 'FAILED',
                error_message = '서버가 재시작되어 벡터 생성을 다시 요청해야 합니다.',
                updated_at = now()
            WHERE embedding_status = 'PROCESSING'
            """);
    }

    public SimilarityView view(UUID referenceId) {
        List<SimilarityView> existing = db.query("""
            SELECT embedding_status, error_message, source_kind, embedding_model
            FROM reference_motion_embeddings WHERE reference_id = ?
            """, (rs, row) -> new SimilarityView(
                rs.getString(1), rs.getString(2), rs.getString(3),
                rs.getString(4), List.of()), referenceId);
        if (existing.isEmpty()) return new SimilarityView("NOT_STARTED", null, null, model, List.of());
        var current = existing.get(0);
        if (!"READY".equals(current.status())) return current;
        return new SimilarityView(current.status(), current.error(), current.sourceKind(),
            current.model(), findClassified(referenceId));
    }

    /** Retrieval-only. The query vector may be unreviewed; results never may be. */
    public List<SimilarCase> findClassified(UUID referenceId) {
        return db.query("""
            SELECT candidate.reference_id, rv.title, c.display_name, c.family_code,
                   GREATEST(-1.0, LEAST(1.0,
                       1.0 - (candidate.embedding <=> query.embedding))) AS similarity,
                   candidate.source_kind
            FROM reference_motion_embeddings query
            JOIN reference_motion_embeddings candidate
              ON candidate.reference_id <> query.reference_id
             AND candidate.embedding_model = query.embedding_model
             AND candidate.embedding_status = 'READY'
            JOIN reference_classifications c ON c.reference_id = candidate.reference_id
            JOIN reference_videos rv ON rv.reference_id = candidate.reference_id
            WHERE query.reference_id = ? AND query.embedding_status = 'READY'
              AND c.review_status = 'CLASSIFIED' AND rv.hidden = FALSE
            ORDER BY candidate.embedding <=> query.embedding
            LIMIT 5
            """, (rs, row) -> new SimilarCase(
                rs.getObject("reference_id", UUID.class),
                rs.getString("title"), rs.getString("display_name"),
                rs.getString("family_code"), rs.getDouble("similarity"),
                rs.getString("source_kind")), referenceId);
    }

    /**
     * On administrator-requested classification: prepare video vector first,
     * then supply only administrator-classified examples as supporting, non-binding examples.
     */
    public String contextForClassification(UUID referenceId, Path video, double durationSeconds) {
        try {
            if (canEmbedVideo(video, durationSeconds)) {
                embedIfNeeded(referenceId, video, null, durationSeconds);
            }
            List<SimilarCase> examples = findClassified(referenceId);
            if (examples.isEmpty()) return "";
            StringBuilder reference = new StringBuilder(
                "다음은 운영자가 운동명을 확정한 유사 영상 사례입니다. 참고만 하고 실제 영상을 우선 판단하세요.\n");
            for (SimilarCase item : examples.stream().limit(3).toList()) {
                reference.append("- 확정 운동명: ").append(item.exerciseName())
                    .append(", 운동군: ").append(item.familyCode())
                    .append(", 벡터 유사도: ")
                    .append(String.format(Locale.ROOT, "%.3f", item.similarity()))
                    .append(" (정확도나 동일 운동 확률이 아님)\n");
            }
            return reference.toString();
        } catch (Exception error) {
            LOG.warn("Retrieval unavailable for {}: {}", referenceId, error.toString());
            return ""; // Gemini video classification must still work if RAG fails.
        }
    }

    /** Index an existing video without changing its publication or classification state. */
    public void ensureIndexedAsync(UUID referenceId, Path video, String verifiedDescription,
                                   double durationSeconds) {
        if ("READY".equals(status(referenceId)) || "PROCESSING".equals(status(referenceId)))
            return;
        try {
            workers.execute(() -> {
                try {
                    embedIfNeeded(referenceId, video, verifiedDescription, durationSeconds);
                } catch (Exception error) {
                    LOG.warn("Indexing failed for {}: {}", referenceId, error.toString());
                }
            });
        } catch (RejectedExecutionException error) {
            db.update("""
                INSERT INTO reference_motion_embeddings
                    (reference_id, embedding_status, error_message)
                VALUES (?, 'FAILED', '검색 자료 생성 요청이 많습니다. 다시 시도해 주세요.')
                ON CONFLICT (reference_id) DO UPDATE
                SET embedding_status = 'FAILED',
                    error_message = '검색 자료 생성 요청이 많습니다. 다시 시도해 주세요.',
                    updated_at = now()
                """, referenceId);
            LOG.warn("Embedding queue is full for {}", referenceId);
        }
    }

    /** Stores movement text as a fallback; this does not assign an exercise category. */
    public void ensureClassificationIndexedAsync(UUID referenceId, Path video,
                                                  String exerciseName, String summary,
                                                  double durationSeconds) {
        if ("READY".equals(status(referenceId)) || "PROCESSING".equals(status(referenceId)))
            return;
        String content = "운동 영상의 동작 특징: " +
            (summary == null || summary.isBlank() ? exerciseName : summary);
        ensureIndexedAsync(referenceId, video, content, durationSeconds);
    }

    private String status(UUID referenceId) {
        List<String> states = db.queryForList(
            "SELECT embedding_status FROM reference_motion_embeddings WHERE reference_id = ?",
            String.class, referenceId);
        return states.isEmpty() ? "NOT_STARTED" : states.get(0);
    }

    private boolean canEmbedVideo(Path video, double duration) throws IOException {
        String name = video.getFileName().toString().toLowerCase(Locale.ROOT);
        return (name.endsWith(".mp4") || name.endsWith(".mov"))
            && Files.isRegularFile(video)
            && Files.size(video) <= MAX_INLINE_BYTES
            && duration > 0 && duration <= MAX_VIDEO_SECONDS;
    }

    private void embedIfNeeded(UUID referenceId, Path video, String fallbackText,
                               double durationSeconds) throws IOException, InterruptedException {
        if ("READY".equals(status(referenceId)) || "PROCESSING".equals(status(referenceId)))
            return;
        db.update("""
            INSERT INTO reference_motion_embeddings(reference_id, embedding_status)
            VALUES (?, 'PROCESSING')
            ON CONFLICT (reference_id) DO UPDATE
            SET embedding_status = 'PROCESSING', error_message = NULL, updated_at = now()
            """, referenceId);

        try {
            if (apiKey.isBlank()) throw new IOException("Gemini API 키가 설정되지 않았습니다.");
            boolean videoMode = canEmbedVideo(video, durationSeconds);
            if (!videoMode && (fallbackText == null || fallbackText.isBlank())) {
                throw new IOException("긴 영상은 분류 설명 생성 이후 벡터를 만들 수 있습니다.");
            }

            ObjectNode request = mapper.createObjectNode();
            request.put("model", "models/" + model);
            ObjectNode content = request.putObject("content");
            ObjectNode part = content.putArray("parts").addObject();
            if (videoMode) {
                String mime = video.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".mov")
                    ? "video/quicktime" : "video/mp4";
                ObjectNode data = part.putObject("inline_data");
                data.put("mime_type", mime);
                data.put("data", Base64.getEncoder().encodeToString(Files.readAllBytes(video)));
            } else {
                part.put("text", fallbackText);
            }
            request.putObject("embedContentConfig").put("outputDimensionality", DIMENSIONS);
            HttpRequest httpRequest = HttpRequest.newBuilder(
                    URI.create("https://generativelanguage.googleapis.com/v1beta/models/" +
                        model + ":embedContent"))
                .timeout(Duration.ofMinutes(3))
                .header("x-goog-api-key", apiKey)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(request.toString()))
                .build();
            HttpResponse<String> response = client.send(
                httpRequest, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                String body = response.body() == null ? "" : response.body().replaceAll("\\s+", " ");
                throw new IOException("Gemini 임베딩 API " + response.statusCode() + ": " +
                    body.substring(0, Math.min(220, body.length())));
            }
            JsonNode result = mapper.readTree(response.body());
            JsonNode values = result.path("embedding").path("values");
            if (!values.isArray()) values = result.path("embeddings").path(0).path("values");
            String vector = vectorLiteral(values);

            db.update("""
                UPDATE reference_motion_embeddings
                SET embedding = ?::vector, embedding_status = 'READY',
                    embedding_model = ?, source_kind = ?, error_message = NULL,
                    indexed_at = now(), updated_at = now()
                WHERE reference_id = ?
                """, vector, model, videoMode ? "VIDEO" : "TEXT", referenceId);
        } catch (Exception error) {
            String message = error.getMessage() == null ? "임베딩 생성 실패" : error.getMessage();
            try {
                db.update("""
                    UPDATE reference_motion_embeddings
                    SET embedding_status = 'FAILED', error_message = ?, updated_at = now()
                    WHERE reference_id = ?
                    """, message.substring(0, Math.min(500, message.length())), referenceId);
            } catch (Exception persist) {
                LOG.warn("Could not persist vector failure for {}", referenceId, persist);
            }
            if (error instanceof InterruptedException interrupted) throw interrupted;
            if (error instanceof IOException io) throw io;
            throw new IOException("임베딩 저장 실패: " + error.getClass().getSimpleName(), error);
        }
    }

    static String vectorLiteral(JsonNode values) throws IOException {
        if (!values.isArray() || values.size() != DIMENSIONS)
            throw new IOException("임베딩 벡터 크기가 768이 아닙니다.");
        double normSq = 0;
        double[] numbers = new double[DIMENSIONS];
        for (int i = 0; i < DIMENSIONS; i++) {
            double v = values.get(i).asDouble(Double.NaN);
            if (!Double.isFinite(v)) throw new IOException("임베딩에 잘못된 숫자가 포함됐습니다.");
            normSq += v * v;
            numbers[i] = v;
        }
        if (!Double.isFinite(normSq) || normSq <= 0) throw new IOException("빈 임베딩 벡터입니다.");
        double norm = Math.sqrt(normSq);
        StringBuilder literal = new StringBuilder("[");
        for (int i = 0; i < DIMENSIONS; i++) {
            if (i > 0) literal.append(',');
            literal.append(Double.toString(numbers[i] / norm));
        }
        return literal.append(']').toString();
    }

    @PreDestroy
    public void close() {
        workers.shutdownNow();
    }
}
