package com.motionbook;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
    private static final Duration PLANK_RESULT_RECOVERY_LIMIT = Duration.ofSeconds(280);
    private static final long MAX_PLANK_RESULT_BYTES = 1_048_576L;
    private final JdbcTemplate db;
    private final VideoCatalog catalog;
    private final VideoFiles videos;
    private final PlankAnalysisClient plank;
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
        JdbcTemplate db, VideoCatalog catalog, VideoFiles videos,
        PlankAnalysisClient plank,
        ObjectProvider<AnalysisResultStorage> storage,
        ObjectMapper json,
        PlatformTransactionManager manager,
        @Value("${motionbook.upload-dir:uploads}") String uploadDir,
        @Value("${motionbook.ai.base-url:http://127.0.0.1:8000}") String aiUrl
    ) {
        this.db = db;
        this.catalog = catalog;
        this.videos = videos;
        this.plank = plank;
        this.storage = storage;
        this.json = json;
        this.transaction = new TransactionTemplate(manager);
        this.root = Paths.get(uploadDir).toAbsolutePath().normalize();
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofMinutes(6));
        this.ai = RestClient.builder().requestFactory(factory).baseUrl(aiUrl).build();
    }

    public AnalysisWorkflowService.Submission submit(UUID referenceId, MultipartFile video, UUID userId) throws IOException {
        java.util.Objects.requireNonNull(userId, "Authenticated member UUID is required");
        VideoCatalog.ReferenceVideo reference = catalog.require(referenceId);
        if (!"READY".equals(reference.processingStatus()) || reference.hidden()) {
            throw new ApiException(HttpStatus.CONFLICT, "Reference video is not ready.");
        }
        String exercise = reference.exerciseId();
        if (!List.of("PUSHUP", "SQUAT", "PLANK").contains(exercise)) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                "This precision analyzer is not available yet.");
        }
        Path squatProfile = null;
        if ("SQUAT".equals(exercise)) {
            squatProfile = root.resolve("precision-squat-profiles").resolve(referenceId + ".json");
            if (!SquatPrecisionProfileValidator.isReady(squatProfile)) {
                throw new ApiException(HttpStatus.CONFLICT,
                    "Squat precision reference profile must be prepared first.");
            }
        }
        videos.find(referenceId, "references");
        return enqueue(referenceId, exercise, video, squatProfile, userId);
    }

    private AnalysisWorkflowService.Submission enqueue(
        UUID referenceId, String exercise, MultipartFile video, Path squatProfile, UUID userId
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
                        (analysis_id, reference_id, upload_id, user_id, status, analysis_mode)
                    VALUES (?, ?, ?, ?, 'QUEUED', 'PRECISION')
                    """, analysisId, referenceId, uploadId, userId);
            });
        } catch (RuntimeException error) {
            videos.delete(uploadId, "submissions/precision");
            throw error;
        }
        try {
            workers.execute(() -> execute(analysisId, referenceId, uploadId, exercise, squatProfile));
        } catch (RejectedExecutionException error) {
            fail(analysisId, "QUEUE_FULL", "Precision analysis queue is full.");
            return new AnalysisWorkflowService.Submission(analysisId, "FAILED");
        }
        return new AnalysisWorkflowService.Submission(analysisId, "QUEUED");
    }

    private void execute(UUID id, UUID referenceId, UUID uploadId, String exercise, Path squatProfile) {
        try {
            int claimed = db.update("""
                UPDATE analysis_jobs SET status = 'EXTRACTING', started_at = now(),
                    updated_at = now(), attempt_count = attempt_count + 1
                WHERE analysis_id = ? AND status = 'QUEUED' AND analysis_mode = 'PRECISION'
                """, id);
            if (claimed != 1) return;
            if ("PLANK".equals(exercise)) {
                executePlank(id, referenceId, uploadId);
                return;
            }
            Path workDir = root.resolve("analysis-runs").resolve(id.toString());
            Path referencePose = root.resolve("poses").resolve(referenceId + ".json");
            Path referenceVideo = videos.find(referenceId, "references");
            if ("SQUAT".equals(exercise) && !SquatPrecisionProfileValidator.isReady(squatProfile)) {
                fail(id, "SQUAT_PROFILE_NOT_READY", "Squat precision reference profile must be prepared first.");
                return;
            }
            PrecisionRequest request = new PrecisionRequest(
                1, id, exercise, referenceId,
                videos.find(uploadId, "submissions/precision").toString(),
                referenceVideo.toString(),
                referencePose != null && Files.isRegularFile(referencePose) ? referencePose.toString() : null,
                squatProfile != null ? squatProfile.toString() : null,
                workDir.toString(), Map.of()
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
        } catch (PlankAnalysisClient.Failure error) {
            finishWithOutcome(id, "FAILED", error.code(), error.getMessage());
        } catch (Exception error) {
            LOG.error("Precision analysis {} failed", id, error);
            fail(id, "ANALYSIS_ERROR", "Precision analysis could not be completed.");
        }
    }

    PlankAnalysisClient.Response analyzePlankOrRecover(
        UUID id, PlankAnalysisClient.Request request
    ) throws IOException, InterruptedException {
        Instant requestStarted = Instant.now();
        try {
            return plank.analyze(request);
        } catch (PlankAnalysisClient.Failure failure) {
            Path runsDirectory = root.resolve("runs").normalize();
            Path runDirectory = runsDirectory.resolve(id.toString()).normalize();
            if (!runDirectory.startsWith(runsDirectory)
                || !Files.exists(runDirectory, LinkOption.NOFOLLOW_LINKS)) {
                throw failure;
            }
            Instant recoveryDeadline = requestStarted.plus(PLANK_RESULT_RECOVERY_LIMIT);
            while (true) {
                PlankAnalysisClient.Response recovered = readPublishedPlankResult(id);
                if (recovered != null) return recovered;
                if (!Instant.now().isBefore(recoveryDeadline)) break;
                try {
                    Thread.sleep(250);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw interrupted;
                }
            }
            throw new PlankAnalysisClient.Failure(
                failure.status(),
                "PLANK_RESULT_RECONCILIATION_TIMEOUT",
                "PLANK 완료 결과 파일을 확인하지 못했습니다.",
                false
            );
        }
    }

    PlankAnalysisClient.Response readPublishedPlankResult(UUID id) throws IOException {
        Path realRoot = root.toRealPath();
        Path runsDirectory = realRoot.resolve("runs");
        if (Files.isSymbolicLink(runsDirectory)
            || !Files.isDirectory(runsDirectory, LinkOption.NOFOLLOW_LINKS)) {
            return null;
        }
        Path runDirectory = runsDirectory.resolve(id.toString()).normalize();
        if (!runDirectory.startsWith(runsDirectory) || Files.isSymbolicLink(runDirectory)) {
            throw new IOException("PLANK result directory is not a registered regular directory.");
        }
        if (!Files.isDirectory(runDirectory, LinkOption.NOFOLLOW_LINKS)) return null;
        if (!runDirectory.toRealPath().equals(runDirectory)) {
            throw new IOException("PLANK result directory resolves outside the upload root.");
        }
        Path resultFile = runDirectory.resolve("result.json");
        if (Files.isSymbolicLink(resultFile)
            || !Files.isRegularFile(resultFile, LinkOption.NOFOLLOW_LINKS)) {
            return null;
        }
        if (!resultFile.toRealPath().equals(resultFile)
            || Files.size(resultFile) <= 0
            || Files.size(resultFile) > MAX_PLANK_RESULT_BYTES) {
            throw new IOException("PLANK published result file failed path or size validation.");
        }
        PlankAnalysisClient.Response response = json.readValue(
            resultFile.toFile(), PlankAnalysisClient.Response.class
        );
        if (response == null
            || !id.equals(response.analysisId())
            || !"PLANK".equals(response.exerciseId())
            || !"PRECISION".equals(response.analysisMode())
            || !"OBSERVATION".equals(response.resultKind())) {
            throw new IOException("PLANK published result identity or contract is invalid.");
        }
        return response;
    }

    private void executePlank(UUID id, UUID referenceId, UUID uploadId) throws IOException, InterruptedException {
        Path userFile = videos.find(uploadId, "submissions/precision");
        Path referenceFile = videos.find(referenceId, "references");
        PlankAnalysisClient.Request request = new PlankAnalysisClient.Request(
            1,
            "PLANK",
            id,
            uploadId,
            sharedFile(userFile),
            new PlankAnalysisClient.ReferenceFile(referenceId, null, sharedFile(referenceFile)),
            null,
            false
        );
        PlankAnalysisClient.Response response = analyzePlankOrRecover(id, request);
        if (response != null && "FAILED".equals(response.jobStatus())) {
            String code = response.error() == null ? "PLANK_ANALYSIS_FAILED" : response.error().code();
            String message = response.error() == null
                ? "PLANK 분석을 완료하지 못했습니다."
                : response.error().message();
            fail(id, code, message);
            return;
        }
        if (response == null
            || !id.equals(response.analysisId())
            || !"PLANK".equals(response.exerciseId())
            || !"PRECISION".equals(response.analysisMode())
            || !"OBSERVATION".equals(response.resultKind())
            || response.resultSchemaVersion() != 1
            || response.algorithmVersion() == null
            || response.algorithmVersion().isBlank()
            || response.score() != null
            || response.plankDetails() == null
            || response.feedback() == null
            || response.feedback().stream().anyMatch(value -> value == null || value.isBlank())
            || response.artifacts() == null
            || !List.of("COMPLETED", "NOT_COMPARABLE").contains(response.jobStatus())
            || response.artifacts().stream().anyMatch(artifact ->
                artifact.key() == null || artifact.key().isBlank()
                    || artifact.mediaType() == null || artifact.mediaType().isBlank()
                    || artifact.sizeBytes() <= 0
                    || artifact.sha256() == null
                    || !artifact.sha256().matches("[0-9a-f]{64}"))) {
            fail(id, "PLANK_INVALID_RESPONSE", "PLANK 분석 결과 형식이 올바르지 않습니다.");
            return;
        }
        var artifactKeys = response.artifacts().stream()
            .map(PlankAnalysisClient.Artifact::key)
            .collect(java.util.stream.Collectors.toSet());
        if (!artifactKeys.containsAll(Set.of(
            "SETS", "REFERENCE_DEFINITIONS", "EVENT_CANDIDATES",
            "SUPPORT_TIMELINE", "FEATURE_TIMELINE"
        ))) {
            fail(id, "PLANK_INCOMPLETE_ARTIFACTS", "PLANK 분석 근거 파일이 완전하지 않습니다.");
            return;
        }
        if (db.update("""
            UPDATE analysis_jobs SET status = 'COMPARING', updated_at = now()
            WHERE analysis_id = ? AND status = 'EXTRACTING'
            """, id) != 1) {
            throw new IllegalStateException("PLANK job state changed before result save.");
        }
        AnalysisResultStorage writer = storage.getIfAvailable();
        if (writer == null) {
            fail(id, "RESULT_STORE_UNAVAILABLE", "Result storage is not connected.");
            return;
        }
        List<Map<String, Object>> artifacts = response.artifacts().stream()
            .map(artifact -> Map.<String, Object>of(
                "key", artifact.key(),
                "mediaType", artifact.mediaType(),
                "sizeBytes", artifact.sizeBytes(),
                "sha256", artifact.sha256()
            ))
            .toList();
        transaction.executeWithoutResult(ignored -> {
            writer.save(AnalysisResultPayload.observation(
                id,
                "PLANK",
                List.copyOf(response.feedback()),
                response.algorithmVersion(),
                response.resultSchemaVersion(),
                response.plankDetails(),
                artifacts
            ));
            if (db.update("""
                UPDATE analysis_jobs SET status = ?, updated_at = now(),
                    finished_at = now(), error_code = NULL, error_message = NULL
                WHERE analysis_id = ? AND status = 'COMPARING'
                """, response.jobStatus(), id) != 1) {
                throw new IllegalStateException("PLANK job state changed during result save.");
            }
        });
    }

    private PlankAnalysisClient.SharedFile sharedFile(Path file) throws IOException {
        Path realRoot = root.toRealPath();
        Path normalized = file.toAbsolutePath().normalize();
        Path realFile = normalized.toRealPath();
        if (Files.isSymbolicLink(normalized) || !realFile.equals(normalized)
            || !realFile.startsWith(realRoot) || !Files.isRegularFile(realFile)) {
            throw new IOException("PLANK shared upload path is not a registered regular file.");
        }
        String storageKey = realRoot.relativize(realFile).toString()
            .replace(java.io.File.separatorChar, '/');
        return new PlankAnalysisClient.SharedFile(storageKey, Files.size(realFile), sha256(realFile));
    }

    private String sha256(Path file) throws IOException {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream input = Files.newInputStream(file)) {
                byte[] buffer = new byte[8192];
                int read;
                while ((read = input.read(buffer)) != -1) digest.update(buffer, 0, read);
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 is unavailable.", error);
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
