package com.motionbook;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.time.Instant;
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

@Service
public class AnalysisWorkflowService {
    private static final Logger LOG = LoggerFactory.getLogger(AnalysisWorkflowService.class);
    private final JdbcTemplate db;
    private final VideoCatalog catalog;
    private final VideoFiles videos;
    private final ObjectProvider<AnalysisResultStorage> resultStorage;
    private final TransactionTemplate transaction;
    private final Path uploadRoot;
    private final RestClient ai;
    private final ThreadPoolExecutor workers = new ThreadPoolExecutor(
        1, 1, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(16),
        task -> {
            Thread thread = new Thread(task, "motionbook-user-analysis");
            thread.setDaemon(true);
            return thread;
        }
    );

    public record Submission(UUID analysisId, String status) {}
    public record AnalysisStatus(
        UUID analysisId, String status, String errorCode, String errorMessage,
        Instant createdAt, Instant updatedAt, Instant startedAt, Instant finishedAt
    ) {}

    // Exact FastAPI v1 request/response field names.
    private record AiRequest(
        int schemaVersion, UUID analysisId, String exerciseId, UUID referenceId,
        String userVideoPath, String referenceVideoPath, String referencePosePath,
        String referenceProfilePath, String workDir, Map<String, Object> options
    ) {}
    private record AiResponse(
        int schemaVersion, UUID analysisId, String exerciseId,
        Double score, List<String> feedback, Map<String, Object> squatDetails
    ) {}
    private static class AnalysisFailure extends RuntimeException {
        final String code;
        AnalysisFailure(String code, String message) {
            super(message);
            this.code = code;
        }
    }

    public AnalysisWorkflowService(
        JdbcTemplate db,
        VideoCatalog catalog,
        VideoFiles videos,
        ObjectProvider<AnalysisResultStorage> resultStorage,
        PlatformTransactionManager transactionManager,
        @Value("${motionbook.upload-dir:uploads}") String uploadDir,
        @Value("${motionbook.ai.base-url:http://127.0.0.1:8000}") String aiUrl
    ) {
        this.db = db;
        this.catalog = catalog;
        this.videos = videos;
        this.resultStorage = resultStorage;
        this.transaction = new TransactionTemplate(transactionManager);
        this.uploadRoot = Paths.get(uploadDir).toAbsolutePath().normalize();
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(5));
        requestFactory.setReadTimeout(Duration.ofMinutes(6));
        this.ai = RestClient.builder().requestFactory(requestFactory).baseUrl(aiUrl).build();
    }

    @PostConstruct
    void recoverAbandonedJobs() {
        int changed = db.update("""
            UPDATE analysis_jobs SET status = 'FAILED', error_code = 'SERVER_RESTARTED',
                error_message = '분석 서버 재시작으로 작업이 중단되었습니다. 다시 요청해 주세요.',
                updated_at = now(), finished_at = now()
            WHERE status IN ('QUEUED', 'EXTRACTING', 'COMPARING')
            """);
        if (changed > 0) LOG.warn("Marked {} interrupted analysis jobs as failed", changed);
    }

    public Submission submit(UUID referenceId, MultipartFile video) throws IOException {
        VideoCatalog.ReferenceVideo reference = catalog.require(referenceId);
        if (!"READY".equals(reference.processingStatus()) || reference.hidden()) {
            throw new ApiException(HttpStatus.CONFLICT, "분석 가능한 기준 영상이 아닙니다.");
        }
        // Authorization/entitlement service is not connected yet.
        if (reference.priceKrw() > 0) {
            throw new ApiException(HttpStatus.FORBIDDEN, "유료 영상의 이용 권한을 아직 확인할 수 없습니다.");
        }
        if (!List.of("PUSHUP", "SQUAT").contains(reference.exerciseId())) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "이 운동의 AI 분석기는 아직 연결되지 않았습니다.");
        }
        // Fail before persisting an upload if its reference file has been removed.
        videos.find(referenceId, "references");

        UUID uploadId = UUID.randomUUID();
        UUID analysisId = UUID.randomUUID();
        String group = "submissions/" + reference.exerciseId();
        VideoFiles.Saved saved = videos.save(video, uploadId, group);
        try {
            transaction.executeWithoutResult(ignored -> {
                db.update("""
                    INSERT INTO user_video_uploads
                        (upload_id, exercise_id, original_file_name, duration_seconds)
                    VALUES (?, ?, ?, ?)
                    """, uploadId, reference.exerciseId(), saved.originalName(), saved.durationSeconds());
                db.update("""
                    INSERT INTO analysis_jobs (analysis_id, reference_id, upload_id, status)
                    VALUES (?, ?, ?, 'QUEUED')
                    """, analysisId, referenceId, uploadId);
            });
        } catch (RuntimeException ex) {
            videos.delete(uploadId, group);
            throw ex;
        }
        try {
            workers.execute(() -> analyze(analysisId, referenceId, uploadId, reference.exerciseId()));
        } catch (RejectedExecutionException ex) {
            fail(analysisId, "QUEUE_FULL", "분석 요청이 많아 작업을 접수하지 못했습니다.");
            return new Submission(analysisId, "FAILED");
        }
        return new Submission(analysisId, "QUEUED");
    }

    public AnalysisStatus status(UUID analysisId) {
        List<AnalysisStatus> rows = db.query("""
            SELECT analysis_id, status, error_code, error_message,
                created_at, updated_at, started_at, finished_at
            FROM analysis_jobs WHERE analysis_id = ?
            """, (rs, row) -> new AnalysisStatus(
                rs.getObject("analysis_id", UUID.class), rs.getString("status"),
                rs.getString("error_code"), rs.getString("error_message"),
                rs.getTimestamp("created_at").toInstant(),
                rs.getTimestamp("updated_at").toInstant(),
                instantOrNull(rs.getTimestamp("started_at")),
                instantOrNull(rs.getTimestamp("finished_at"))
            ), analysisId);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "분석 요청을 찾을 수 없습니다.");
        return rows.get(0);
    }

    private static Instant instantOrNull(java.sql.Timestamp value) {
        return value == null ? null : value.toInstant();
    }

    private void analyze(UUID analysisId, UUID referenceId, UUID uploadId, String exerciseId) {
        try {
            int updated = db.update("""
                UPDATE analysis_jobs SET status = 'EXTRACTING',
                    started_at = now(), updated_at = now(), attempt_count = attempt_count + 1
                WHERE analysis_id = ? AND status = 'QUEUED'
                """, analysisId);
            if (updated != 1) return;
            Path userVideo = videos.find(uploadId, "submissions/" + exerciseId);
            Path referenceVideo = videos.find(referenceId, "references");
            Path referencePose = uploadRoot.resolve("poses").resolve(referenceId + ".json");
            Path referenceProfile = uploadRoot.resolve("profiles").resolve(referenceId + ".json");
            Path workDir = uploadRoot.resolve("analysis-runs").resolve(analysisId.toString());
            AiRequest request = new AiRequest(
                1, analysisId, exerciseId, referenceId,
                userVideo.toString(), referenceVideo.toString(),
                Files.isRegularFile(referencePose) ? referencePose.toString() : null,
                Files.isRegularFile(referenceProfile) ? referenceProfile.toString() : null,
                workDir.toString(), Map.of()
            );

            AiResponse response;
            try {
                response = ai.post().uri("/internal/analyze")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(request).retrieve().body(AiResponse.class);
            } catch (RestClientResponseException ex) {
                if (ex.getStatusCode().value() == 422) {
                    throw new AnalysisFailure("AI_INVALID_INPUT", "AI가 영상을 분석할 수 없었습니다.");
                }
                if (ex.getStatusCode().value() == 503) {
                    throw new AnalysisFailure("AI_BUSY", "AI 분석 서버를 지금 사용할 수 없습니다.");
                }
                throw new AnalysisFailure("AI_SERVER_ERROR", "AI 분석 중 서버 오류가 발생했습니다.");
            } catch (org.springframework.web.client.RestClientException ex) {
                throw new AnalysisFailure("AI_UNAVAILABLE", "AI 분석 서버에 연결할 수 없습니다.");
            }
            if (response == null || response.schemaVersion() != 1
                || !analysisId.equals(response.analysisId())
                || !exerciseId.equals(response.exerciseId())
                || response.score() == null || !Double.isFinite(response.score())
                || response.score() < 0 || response.score() > 100
                || response.feedback() == null || response.feedback().isEmpty()
                || response.feedback().stream().anyMatch(s -> s == null || s.isBlank())) {
                throw new AnalysisFailure("AI_INVALID_RESPONSE", "AI 분석 응답이 올바르지 않습니다.");
            }

            db.update("""
                UPDATE analysis_jobs SET status = 'COMPARING', updated_at = now()
                WHERE analysis_id = ? AND status = 'EXTRACTING'
                """, analysisId);
            AnalysisResultStorage storage = resultStorage.getIfAvailable();
            if (storage == null) {
                throw new AnalysisFailure("RESULT_STORE_UNAVAILABLE", "결과 저장 기능 연결이 아직 완료되지 않았습니다.");
            }
            storage.save(new AnalysisResultPayload(
                analysisId, exerciseId, response.score(),
                List.copyOf(response.feedback()), response.squatDetails()
            ));
            db.update("""
                UPDATE analysis_jobs SET status = 'COMPLETED', error_code = NULL,
                    error_message = NULL, updated_at = now(), finished_at = now()
                WHERE analysis_id = ? AND status = 'COMPARING'
                """, analysisId);
        } catch (AnalysisFailure ex) {
            fail(analysisId, ex.code, ex.getMessage());
        } catch (Exception ex) {
            if (ex instanceof InterruptedException) Thread.currentThread().interrupt();
            LOG.error("Analysis {} failed", analysisId, ex);
            fail(analysisId, "ANALYSIS_ERROR", "분석 처리 또는 결과 저장 중 오류가 발생했습니다.");
        }
    }

    private void fail(UUID id, String code, String message) {
        db.update("""
            UPDATE analysis_jobs SET status = 'FAILED', error_code = ?, error_message = ?,
                updated_at = now(), finished_at = now()
            WHERE analysis_id = ? AND status <> 'COMPLETED'
            """, code, message, id);
        LOG.warn("Analysis {} failed: {}", id, code);
    }

    @PreDestroy
    public void shutdown() {
        workers.shutdownNow();
    }
}
