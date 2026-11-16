package com.motionbook;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.multipart.MultipartFile;
import jakarta.annotation.PreDestroy;
import tools.jackson.databind.ObjectMapper;

/** Exercise-specific precision is intentionally independent of the generic comparator. */
@Service
public class PrecisionWorkflowService {
    private static final Logger LOG = LoggerFactory.getLogger(PrecisionWorkflowService.class);
    private final JdbcTemplate db;
    private final VideoCatalog catalog;
    private final VideoFiles videos;
    private final StudioDemoVideos studioVideos;
    private static final UUID STUDIO_DEMO_REFERENCE_ID = UUID.fromString("ffffffff-ffff-4fff-8fff-ffffffff0001");
    private final ObjectProvider<AnalysisResultStorage> storage;
    private final TransactionTemplate transaction;
    private final Path root;
    private final RestClient ai;
    private final ObjectMapper json;
    private final ThreadPoolExecutor workers = new ThreadPoolExecutor(
        1, 1, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(8),
        runnable -> {
            Thread thread = new Thread(runnable, "motionbook-precision-analysis");
            thread.setDaemon(true);
            return thread;
        }
    );

    private record PrecisionRequest(
        int schemaVersion, UUID analysisId, String exerciseId, UUID referenceId,
        String userVideoPath, String referenceVideoPath, String referencePosePath,
        String referenceProfilePath, String workDir, Map<String, Object> options
    ) {}
    private record PrecisionResponse(
        int schemaVersion, UUID analysisId, String exerciseId, Double score,
        List<String> feedback, Map<String, Object> squatDetails
    ) {}

    public PrecisionWorkflowService(
        JdbcTemplate db, VideoCatalog catalog, VideoFiles videos, StudioDemoVideos studioVideos,
        ObjectProvider<AnalysisResultStorage> storage,
        ObjectMapper json,
        PlatformTransactionManager manager,
        @Value("${motionbook.upload-dir:uploads}") String uploadDir,
        @Value("${motionbook.ai.base-url:http://127.0.0.1:8000}") String aiUrl
    ) {
        this.db = db;
        this.catalog = catalog;
        this.videos = videos;
        this.studioVideos = studioVideos;
        this.storage = storage;
        this.json = json;
        this.transaction = new TransactionTemplate(manager);
        this.root = Paths.get(uploadDir).toAbsolutePath().normalize();
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofMinutes(6));
        this.ai = RestClient.builder().requestFactory(factory).baseUrl(aiUrl).build();
    }

    public AnalysisWorkflowService.Submission submit(UUID referenceId, MultipartFile video) throws IOException {
        VideoCatalog.ReferenceVideo reference = catalog.require(referenceId);
        if (!"READY".equals(reference.processingStatus()) || reference.hidden()) {
            throw new ApiException(HttpStatus.CONFLICT, "Reference video is not ready.");
        }
        if (reference.priceKrw() > 0) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Purchase entitlement is not connected.");
        }
        String exercise = reference.exerciseId();
        if (!List.of("PUSHUP", "SQUAT").contains(exercise)) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                "This precision analyzer is not available yet.");
        }
        Path squatProfile = root.resolve("precision-squat-profiles").resolve(referenceId + ".json");
        if ("SQUAT".equals(exercise) && !Files.isRegularFile(squatProfile)) {
            throw new ApiException(HttpStatus.CONFLICT,
                "Squat precision reference profile must be prepared first.");
        }
        videos.find(referenceId, "references");
        return enqueue(referenceId, exercise, video, squatProfile, false);
    }

    /** The Studio uses motion/, never a commercial reference registration. */
    public AnalysisWorkflowService.Submission submitStudioDemo(
        String exercise, MultipartFile video
    ) throws IOException {
        if (!"PUSHUP".equals(exercise)) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                "This exercise does not have a Studio demo analyzer and video yet.");
        }
        studioVideos.require(exercise);
        return enqueue(STUDIO_DEMO_REFERENCE_ID, exercise, video, null, true);
    }

    private AnalysisWorkflowService.Submission enqueue(
        UUID referenceId, String exercise, MultipartFile video, Path squatProfile, boolean studioDemo
    ) throws IOException {
        UUID uploadId = UUID.randomUUID();
        UUID analysisId = UUID.randomUUID();
        VideoFiles.Saved saved = videos.save(video, uploadId, "submissions/precision");
        try {
            transaction.executeWithoutResult(ignored -> {
                db.update("""
                    INSERT INTO user_video_uploads
                        (upload_id, exercise_id, original_file_name, duration_seconds)
                    VALUES (?, ?, ?, ?)
                    """, uploadId, exercise, saved.originalName(), saved.durationSeconds());
                db.update("""
                    INSERT INTO analysis_jobs
                        (analysis_id, reference_id, upload_id, status, analysis_mode)
                    VALUES (?, ?, ?, 'QUEUED', 'PRECISION')
                    """, analysisId, studioDemo ? null : referenceId, uploadId);
            });
        } catch (RuntimeException error) {
            videos.delete(uploadId, "submissions/precision");
            throw error;
        }
        try {
            workers.execute(() -> execute(analysisId, referenceId, uploadId, exercise, squatProfile, studioDemo));
        } catch (RejectedExecutionException error) {
            fail(analysisId, "QUEUE_FULL", "Precision analysis queue is full.");
            return new AnalysisWorkflowService.Submission(analysisId, "FAILED");
        }
        return new AnalysisWorkflowService.Submission(analysisId, "QUEUED");
    }

    private void execute(UUID id, UUID referenceId, UUID uploadId, String exercise, Path squatProfile, boolean studioDemo) {
        try {
            int claimed = db.update("""
                UPDATE analysis_jobs SET status = 'EXTRACTING', started_at = now(),
                    updated_at = now(), attempt_count = attempt_count + 1
                WHERE analysis_id = ? AND status = 'QUEUED' AND analysis_mode = 'PRECISION'
                """, id);
            if (claimed != 1) return;
            Path workDir = root.resolve("analysis-runs").resolve(id.toString());
            Path referencePose = studioDemo ? null : root.resolve("poses").resolve(referenceId + ".json");
            Path referenceVideo = studioDemo
                ? studioVideos.require(exercise) : videos.find(referenceId, "references");
            PrecisionRequest request = new PrecisionRequest(
                1, id, exercise, referenceId,
                videos.find(uploadId, "submissions/precision").toString(),
                referenceVideo.toString(),
                referencePose != null && Files.isRegularFile(referencePose) ? referencePose.toString() : null,
                squatProfile != null && Files.isRegularFile(squatProfile) ? squatProfile.toString() : null,
                workDir.toString(), studioDemo ? Map.of("studioDemo", true) : Map.of()
            );
            PrecisionResponse response;
            try {
                response = ai.post().uri("/internal/analyze/precision")
                    .contentType(MediaType.APPLICATION_JSON).body(request)
                    .retrieve().body(PrecisionResponse.class);
            } catch (RestClientResponseException error) {
                var rejection = AnalysisOutcomeClassifier.classify(error);
                finishWithOutcome(id, rejection.status(), rejection.code(), rejection.message());
                return;
            }
            if (response == null || response.schemaVersion() != 1
                || !id.equals(response.analysisId())
                || !exercise.equals(response.exerciseId())
                || response.score() == null || !Double.isFinite(response.score())
                || response.score() < 0 || response.score() > 100
                || response.feedback() == null || response.feedback().isEmpty()
                || response.feedback().stream().anyMatch(s -> s == null || s.isBlank())) {
                fail(id, "AI_INVALID_RESPONSE", "Invalid precision result.");
                return;
            }
            db.update("""
                UPDATE analysis_jobs SET status = 'COMPARING', updated_at = now()
                WHERE analysis_id = ? AND status = 'EXTRACTING'
                """, id);
            AnalysisResultStorage writer = storage.getIfAvailable();
            if (writer == null) {
                fail(id, "RESULT_STORE_UNAVAILABLE", "Result storage is not connected.");
                return;
            }
            Files.write(workDir.resolve("precision-result.json"), json.writeValueAsBytes(response));
            transaction.executeWithoutResult(ignored -> {
                writer.save(new AnalysisResultPayload(id, exercise, response.score(),
                    List.copyOf(response.feedback()), response.squatDetails()));
                if (db.update("""
                    UPDATE analysis_jobs SET status = 'COMPLETED', updated_at = now(),
                        finished_at = now(), error_code = NULL, error_message = NULL
                    WHERE analysis_id = ? AND status = 'COMPARING'
                    """, id) != 1) {
                    throw new IllegalStateException("Job status changed during result save.");
                }
            });
        } catch (Exception error) {
            LOG.error("Precision analysis {} failed", id, error);
            fail(id, "ANALYSIS_ERROR", "Precision analysis could not be completed.");
        }
    }

    private void fail(UUID id, String code, String message) {
        finishWithOutcome(id, "FAILED", code, message);
    }

    private void finishWithOutcome(UUID id, String status, String code, String message) {
        if (!"FAILED".equals(status) && !"NOT_COMPARABLE".equals(status)) {
            throw new IllegalArgumentException("Unexpected terminal analysis status.");
        }
        db.update("""
            UPDATE analysis_jobs SET status = ?, error_code = ?, error_message = ?,
                finished_at = now(), updated_at = now()
            WHERE analysis_id = ? AND status IN ('QUEUED', 'EXTRACTING', 'COMPARING')
            """, status, code, message, id);
    }

    @PreDestroy
    public void shutdown() {
        workers.shutdownNow();
    }
}
