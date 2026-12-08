package com.motionbook;

import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
import tools.jackson.databind.ObjectMapper;

/** Independent, model-backed Studio analysis. Never uses an expert reference video. */
@Service
public class StudioModelWorkflowService {
    private static final Logger LOG = LoggerFactory.getLogger(StudioModelWorkflowService.class);
    private static final List<String> EXERCISES = List.of("SQUAT", "PUSHUP", "PLANK");
    private final JdbcTemplate db;
    private final VideoFiles videos;
    private final ObjectMapper json;
    private final TransactionTemplate transaction;
    private final RestClient ai;
    private final Path root;
    private final ThreadPoolExecutor workers = new ThreadPoolExecutor(
        1, 1, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(8),
        work -> {
            Thread thread = new Thread(work, "motionbook-studio-model");
            thread.setDaemon(true);
            return thread;
        }
    );

    public record ModelStatus(String exerciseId, boolean ready, String modelFamily,
                              String modelVersion, String cameraView, String message) {}
    private record ModelRequest(int schemaVersion, UUID analysisId, String exerciseId,
                                String userVideoPath, String workDir) {}
    private record ModelResult(int schemaVersion, UUID analysisId, String exerciseId,
                               String analysisMode, String modelFamily, String modelVersion,
                               String featureSchema, String predictedLabel, Double confidence,
                               Double poseQuality, List<String> feedback) {}

    public StudioModelWorkflowService(
        JdbcTemplate db, VideoFiles videos, ObjectMapper json,
        PlatformTransactionManager manager,
        @Value("${motionbook.upload-dir:uploads}") String uploadDir,
        @Value("${motionbook.ai.base-url:http://127.0.0.1:8000}") String aiUrl
    ) {
        this.db = db;
        this.videos = videos;
        this.json = json;
        this.transaction = new TransactionTemplate(manager);
        this.root = Paths.get(uploadDir).toAbsolutePath().normalize();
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(3));
        factory.setReadTimeout(Duration.ofMinutes(6));
        this.ai = RestClient.builder().requestFactory(factory).baseUrl(aiUrl).build();
    }

    public List<ModelStatus> models() {
        try {
            ModelStatus[] status = ai.get().uri("/internal/studio/models")
                .retrieve().body(ModelStatus[].class);
            if (status == null) throw new IllegalStateException("Studio model status unavailable.");
            return Arrays.stream(status).filter(s -> EXERCISES.contains(s.exerciseId())).toList();
        } catch (Exception error) {
            LOG.warn("Studio model status unavailable: {}", error.toString());
            return EXERCISES.stream()
                .map(exercise -> new ModelStatus(exercise, false, "XGBOOST", null, null,
                    "AI 서버에 연결할 수 없습니다."))
                .toList();
        }
    }

    public AnalysisWorkflowService.Submission submit(String exercise, MultipartFile video) throws IOException {
        if (!EXERCISES.contains(exercise)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "지원하지 않는 운동입니다.");
        }
        if (models().stream().noneMatch(s -> exercise.equals(s.exerciseId()) && s.ready())) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                "해당 운동의 XGBoost 학습 모델이 준비되지 않았습니다.");
        }
        UUID uploadId = UUID.randomUUID();
        UUID analysisId = UUID.randomUUID();
        VideoFiles.Saved saved = videos.save(video, uploadId, "submissions/studio-model");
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
                    VALUES (?, NULL, ?, 'QUEUED', 'MODEL_INFERENCE')
                    """, analysisId, uploadId);
            });
        } catch (RuntimeException error) {
            videos.delete(uploadId, "submissions/studio-model");
            throw error;
        }
        try {
            workers.execute(() -> execute(analysisId, exercise, uploadId));
        } catch (RejectedExecutionException error) {
            fail(analysisId, "FAILED", "QUEUE_FULL", "자체 AI 분석 요청이 많습니다.");
            return new AnalysisWorkflowService.Submission(analysisId, "FAILED");
        }
        return new AnalysisWorkflowService.Submission(analysisId, "QUEUED");
    }

    private void execute(UUID id, String exercise, UUID uploadId) {
        try {
            int claimed = db.update("""
                UPDATE analysis_jobs SET status = 'EXTRACTING', started_at = now(),
                    updated_at = now(), attempt_count = attempt_count + 1
                WHERE analysis_id = ? AND status = 'QUEUED' AND analysis_mode = 'MODEL_INFERENCE'
                """, id);
            if (claimed != 1) return;
            Path work = root.resolve("analysis-runs").resolve(id.toString());
            ModelRequest request = new ModelRequest(1, id, exercise,
                videos.find(uploadId, "submissions/studio-model").toString(), work.toString());
            ModelResult result;
            try {
                result = ai.post().uri("/internal/analyze/model")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(request).retrieve().body(ModelResult.class);
            } catch (RestClientResponseException error) {
                boolean invalidVideo = error.getStatusCode().value() == 422;
                fail(id, invalidVideo ? "NOT_COMPARABLE" : "FAILED",
                    invalidVideo ? "POSE_NOT_DETECTED" : "MODEL_INFERENCE_FAILED",
                    invalidVideo ? "관절 인식이 부족합니다. 촬영 가이드를 확인해 주세요."
                                 : "XGBoost 모델 분석에 실패했습니다.");
                return;
            }
            if (!valid(id, exercise, result)) {
                fail(id, "FAILED", "INVALID_MODEL_OUTPUT", "학습 모델의 분석 결과가 올바르지 않습니다.");
                return;
            }
            db.update("""
                UPDATE analysis_jobs SET status = 'COMPARING', updated_at = now()
                WHERE analysis_id = ? AND status = 'EXTRACTING'
                """, id);
            String feedback = json.writeValueAsString(result.feedback());
            transaction.executeWithoutResult(ignored -> {
                if (db.update("""
                    UPDATE analysis_jobs SET result_exercise_id=?, result_model_family=?, result_model_version=?,
                        result_feature_schema=?, result_predicted_label=?, result_confidence=?, result_pose_quality=?,
                        result_feedback_json=?, result_result_kind='MODEL_INFERENCE', result_result_schema_version=1,
                        result_algorithm_version=?, result_created_at=now(), result_artifacts_json='[]'::jsonb
                    WHERE analysis_id=? AND result_feedback_json IS NULL
                    """, exercise, result.modelFamily(), result.modelVersion(),
                    result.featureSchema(), result.predictedLabel(), result.confidence(),
                    result.poseQuality(), feedback, result.modelVersion(), id) != 1) {
                    throw new IllegalStateException("Studio model result already exists.");
                }
                if (db.update("""
                    UPDATE analysis_jobs SET status = 'COMPLETED',
                      updated_at = now(), finished_at = now(), error_code = NULL, error_message = NULL
                    WHERE analysis_id = ? AND status = 'COMPARING' AND analysis_mode = 'MODEL_INFERENCE'
                    """, id) != 1) {
                    throw new IllegalStateException("Studio analysis status changed.");
                }
            });
        } catch (Exception error) {
            LOG.error("Studio model inference {} failed", id, error);
            fail(id, "FAILED", "MODEL_INFERENCE_FAILED", "자체 AI 분석에 실패했습니다.");
        }
    }

    private static boolean valid(UUID id, String exercise, ModelResult r) {
        return r != null && r.schemaVersion() == 1
            && id.equals(r.analysisId()) && exercise.equals(r.exerciseId())
            && "MODEL_INFERENCE".equals(r.analysisMode())
            && "XGBOOST".equals(r.modelFamily())
            && r.modelVersion() != null && !r.modelVersion().isBlank()
            && "pose-summary-v1".equals(r.featureSchema())
            && r.predictedLabel() != null && !r.predictedLabel().isBlank()
            && r.confidence() != null && Double.isFinite(r.confidence())
            && r.confidence() >= 0 && r.confidence() <= 1
            && r.poseQuality() != null && Double.isFinite(r.poseQuality())
            && r.poseQuality() >= 0 && r.poseQuality() <= 1
            && r.feedback() != null && !r.feedback().isEmpty()
            && r.feedback().stream().allMatch(m -> m != null && !m.isBlank());
    }

    private void fail(UUID id, String status, String code, String message) {
        db.update("""
            UPDATE analysis_jobs SET status = ?, error_code = ?, error_message = ?,
                updated_at = now(), finished_at = now()
            WHERE analysis_id = ? AND status IN ('QUEUED', 'EXTRACTING', 'COMPARING')
                AND analysis_mode = 'MODEL_INFERENCE'
            """, status, code, message, id);
    }

    @PreDestroy
    public void shutdown() {
        workers.shutdownNow();
    }
}
