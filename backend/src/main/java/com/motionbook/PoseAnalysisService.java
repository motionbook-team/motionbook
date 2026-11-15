package com.motionbook;

import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.List;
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

/** Runs YOLO pose validation and builds the generic reference profile. */
@Service
public class PoseAnalysisService {
    private static final Logger LOG = LoggerFactory.getLogger(PoseAnalysisService.class);
    private static final int LOG_TAIL_BYTES = 16 * 1024;

    private final JdbcTemplate db;
    private final Path uploadDirectory;
    private final Path pythonScript;
    private final Path modelFile;
    private final Path profileScript;
    private final Path precisionSquatScript;
    private final String python;
    private final ThreadPoolExecutor workers = new ThreadPoolExecutor(
        2, 2, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(16),
        task -> {
            Thread thread = new Thread(task, "motionbook-pose");
            thread.setDaemon(true);
            return thread;
        }
    );

    public PoseAnalysisService(
        JdbcTemplate db,
        @Value("${motionbook.upload-dir:uploads}") String uploadDir,
        @Value("${motionbook.pose-python:}") String pythonPath,
        @Value("${motionbook.pose-model:../yolo26n-pose.pt}") String modelPath,
        @Value("${motionbook.pose-script:../ai-server/analyze_pose.py}") String scriptPath,
        @Value("${motionbook.profile-script:../ai-server/build_common_profile.py}") String profileScriptPath,
        @Value("${motionbook.precision-squat-script:../ai-server/prepare_precision_squat.py}") String precisionSquatScriptPath
    ) {
        this.db = db;
        this.uploadDirectory = Paths.get(uploadDir).toAbsolutePath().normalize();
        this.pythonScript = Paths.get(scriptPath).toAbsolutePath().normalize();
        this.modelFile = Paths.get(modelPath).toAbsolutePath().normalize();
        this.profileScript = Paths.get(profileScriptPath).toAbsolutePath().normalize();
        this.precisionSquatScript = Paths.get(precisionSquatScriptPath).toAbsolutePath().normalize();
        this.python = pythonPath == null || pythonPath.isBlank() ? "python" : pythonPath;
    }

    public void submit(UUID referenceId, Path source) {
        try {
            workers.execute(() -> analyze(referenceId, source));
        } catch (RejectedExecutionException error) {
            db.update("""
                UPDATE reference_videos
                SET processing_status = 'FAILED',
                    pose_error = '영상 검토 요청이 많습니다. 잠시 후 다시 등록해 주세요.'
                WHERE reference_id = ? AND processing_status = 'PROCESSING'
                """, referenceId);
            LOG.warn("YOLO review queue is full for {}", referenceId);
        }
    }

    private void analyze(UUID referenceId, Path source) {
        Path poses = uploadDirectory.resolve("poses");
        Path output = poses.resolve(referenceId + ".json");
        Path temp = poses.resolve(referenceId + ".processing.json");
        Path profiles = uploadDirectory.resolve("profiles");
        Path profile = profiles.resolve(referenceId + ".json");
        Path profileTemp = profiles.resolve(referenceId + ".processing.json");
        Path logs = uploadDirectory.resolve("processing-logs");
        Path poseLog = logs.resolve(referenceId + "-pose.log");
        Path profileLog = logs.resolve(referenceId + "-profile.log");
        boolean ready = false;

        try {
            Files.createDirectories(poses);
            Files.createDirectories(profiles);
            Files.createDirectories(logs);

            Files.deleteIfExists(temp);
            Files.deleteIfExists(profileTemp);
            String poseOutput = runProcess(
                List.of(
                    python, pythonScript.toString(),
                    "--input", source.toString(),
                    "--output", temp.toString(),
                    "--model", modelFile.toString()
                ),
                poseLog,
                240,
                "동작 분석 제한 시간을 초과했습니다."
            );
            if (!Files.isRegularFile(temp)) {
                throw new IOException(
                    poseOutput.isBlank()
                        ? "동작을 확인할 수 없습니다. 다시 촬영해 주세요."
                        : poseOutput
                );
            }

            Files.move(temp, output, StandardCopyOption.REPLACE_EXISTING);
            String profileOutput = runProcess(
                List.of(
                    python, profileScript.toString(),
                    "--pose", output.toString(),
                    "--output", profileTemp.toString()
                ),
                profileLog,
                30,
                "공통 기준 동작 데이터 생성 시간이 초과됐습니다."
            );
            if (!Files.isRegularFile(profileTemp)) {
                throw new IOException(
                    profileOutput.isBlank()
                        ? "공통 기준 동작 데이터를 만들지 못했습니다."
                        : profileOutput
                );
            }

            Files.move(profileTemp, profile, StandardCopyOption.REPLACE_EXISTING);
            int changed = db.update("""
                UPDATE reference_videos
                SET processing_status = 'READY', pose_error = NULL
                WHERE reference_id = ? AND processing_status = 'PROCESSING'
                """, referenceId);

            if (changed == 1) {
                ready = true;
                Files.deleteIfExists(poseLog);
                Files.deleteIfExists(profileLog);
            } else {
                Files.deleteIfExists(output);
                Files.deleteIfExists(profile);
            }
        } catch (Exception error) {
            if (error instanceof InterruptedException) Thread.currentThread().interrupt();
            String detail = error.getMessage() == null ? "" : error.getMessage();
            String userMessage = detail.contains("VIDEO_REJECTED")
                ? "동작을 정확히 확인할 수 없습니다. 사람이 잘 보이도록 다시 촬영해 주세요."
                : "동작 분석을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.";
            db.update("""
                UPDATE reference_videos SET processing_status = 'FAILED', pose_error = ?
                WHERE reference_id = ? AND processing_status = 'PROCESSING'
                """, userMessage, referenceId);
            LOG.warn("YOLO review failed for {}: {}", referenceId, detail);
        } finally {
            deleteQuietly(temp);
            deleteQuietly(profileTemp);
            if (!ready) {
                deleteQuietly(output);
                deleteQuietly(profile);
            }
        }
    }

    /** Builds the exercise-specific squat profile after an administrator assigns SQUAT. */
    public void prepareSquatPrecisionProfile(UUID referenceId, Path video) {
        try {
            workers.execute(() -> prepareSquatPrecision(referenceId, video));
        } catch (RejectedExecutionException error) {
            LOG.warn("Squat profile queue is full for {}", referenceId);
        }
    }

    private void prepareSquatPrecision(UUID referenceId, Path video) {
        Path folder = uploadDirectory.resolve("precision-squat-profiles");
        Path output = folder.resolve(referenceId + ".json");
        Path log = folder.resolve(referenceId + ".log");

        try {
            Files.createDirectories(folder);
            if (Files.isRegularFile(output)) return;

            runProcess(
                List.of(
                    python, precisionSquatScript.toString(),
                    "--video", video.toString(),
                    "--output", output.toString()
                ),
                log,
                600,
                "스쿼트 정밀 분석 기준 데이터 생성 시간이 초과됐습니다."
            );
            if (!Files.isRegularFile(output)) {
                throw new IOException("스쿼트 정밀 분석 기준 데이터를 만들지 못했습니다.");
            }
            Files.deleteIfExists(log);
        } catch (Exception error) {
            if (error instanceof InterruptedException) Thread.currentThread().interrupt();
            LOG.warn("Squat precision profile unavailable for {}: {}", referenceId, error.toString());
            deleteQuietly(output);
        }
    }

    private String runProcess(
        List<String> command, Path log, int timeoutSeconds, String timeoutMessage
    ) throws IOException, InterruptedException {
        Files.createDirectories(log.getParent());
        Process process = new ProcessBuilder(command)
            .redirectErrorStream(true)
            .redirectOutput(log.toFile())
            .start();

        if (!process.waitFor(timeoutSeconds, TimeUnit.SECONDS)) {
            process.destroy();
            if (!process.waitFor(2, TimeUnit.SECONDS)) {
                process.destroyForcibly();
                process.waitFor(2, TimeUnit.SECONDS);
            }
            throw new IOException(timeoutMessage);
        }

        String output = readLogTail(log);
        if (process.exitValue() != 0) {
            throw new IOException(output.isBlank()
                ? "분석 프로그램이 오류와 함께 종료됐습니다."
                : output);
        }
        return output;
    }

    private static String readLogTail(Path log) throws IOException {
        if (!Files.isRegularFile(log)) return "";
        try (RandomAccessFile file = new RandomAccessFile(log.toFile(), "r")) {
            long length = file.length();
            long start = Math.max(0, length - LOG_TAIL_BYTES);
            byte[] bytes = new byte[(int) (length - start)];
            file.seek(start);
            file.readFully(bytes);
            return new String(bytes, StandardCharsets.UTF_8).trim();
        }
    }

    private static void deleteQuietly(Path path) {
        try {
            Files.deleteIfExists(path);
        } catch (IOException ignored) {
            // A failed cleanup must not mask the original analysis outcome.
        }
    }

    public void remove(UUID referenceId) throws IOException {
        Files.deleteIfExists(uploadDirectory.resolve("poses").resolve(referenceId + ".json"));
        Files.deleteIfExists(uploadDirectory.resolve("poses").resolve(referenceId + ".processing.json"));
        Files.deleteIfExists(uploadDirectory.resolve("profiles").resolve(referenceId + ".json"));
        Files.deleteIfExists(uploadDirectory.resolve("profiles").resolve(referenceId + ".processing.json"));
        Files.deleteIfExists(uploadDirectory.resolve("precision-squat-profiles").resolve(referenceId + ".json"));
        Files.deleteIfExists(uploadDirectory.resolve("precision-squat-profiles").resolve(referenceId + ".log"));
        Files.deleteIfExists(uploadDirectory.resolve("processing-logs").resolve(referenceId + "-pose.log"));
        Files.deleteIfExists(uploadDirectory.resolve("processing-logs").resolve(referenceId + "-profile.log"));
    }

    @PreDestroy
    public void shutdown() {
        workers.shutdownNow();
    }
}
