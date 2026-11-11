package com.motionbook;

import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class PoseAnalysisService {
    private final JdbcTemplate db;
    private final Path uploadDirectory;
    private final Path pythonScript;
    private final String python;
    private final ExecutorService workers = Executors.newFixedThreadPool(2, task -> {
        Thread thread = new Thread(task, "motionbook-pose");
        thread.setDaemon(true);
        return thread;
    });

    public PoseAnalysisService(
        JdbcTemplate db,
        @Value("${motionbook.upload-dir:uploads}") String uploadDir,
        @Value("${motionbook.pose-python:}") String pythonPath,
        @Value("${motionbook.pose-script:../ai-server/analyze_pose.py}") String scriptPath
    ) {
        this.db = db;
        this.uploadDirectory = Paths.get(uploadDir).toAbsolutePath().normalize();
        this.pythonScript = Paths.get(scriptPath).toAbsolutePath().normalize();
        this.python = pythonPath.isBlank() ? "python" : pythonPath;
    }

    public void submit(UUID referenceId, Path source) {
        workers.submit(() -> analyze(referenceId, source));
    }

    private void analyze(UUID referenceId, Path source) {
        Path poses = uploadDirectory.resolve("poses");
        Path output = poses.resolve(referenceId + ".json");
        Path temp = poses.resolve(referenceId + ".processing.json");
        try {
            Files.createDirectories(poses);
            Process process = new ProcessBuilder(
                python, pythonScript.toString(), "--input", source.toString(),
                "--output", temp.toString()
            ).redirectErrorStream(true).start();
            boolean finished = process.waitFor(240, TimeUnit.SECONDS);
            if (!finished) {
                process.destroyForcibly();
                throw new IOException("동작 분석 제한 시간을 초과했습니다.");
            }
            if (process.exitValue() != 0 || !Files.isRegularFile(temp)) {
                String detail = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
                throw new IOException(detail.isBlank() ? "동작을 확인할 수 없습니다. 다시 촬영해 주세요." : detail);
            }
            // Persist the pose data before announcing that the reference is ready.
            Files.move(temp, output, StandardCopyOption.REPLACE_EXISTING);
            int changed = db.update("""
                UPDATE reference_videos SET processing_status = 'READY', pose_error = NULL
                WHERE reference_id = ? AND processing_status = 'PROCESSING'
                """, referenceId);
            if (changed == 0) Files.deleteIfExists(output);
        } catch (Exception ex) {
            if (ex instanceof InterruptedException) Thread.currentThread().interrupt();
            String message = ex.getMessage() == null ? "" : ex.getMessage();
            String userMessage = message.contains("VIDEO_REJECTED")
                ? "동작을 정확히 확인할 수 없습니다. 사람이 잘 보이도록 다시 촬영해 주세요."
                : "동작 분석을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.";
            db.update("""
                UPDATE reference_videos SET processing_status = 'FAILED', pose_error = ?
                WHERE reference_id = ? AND processing_status = 'PROCESSING'
                """, userMessage, referenceId);
        } finally {
            try { Files.deleteIfExists(temp); } catch (IOException ignored) {}
        }
    }

    public void remove(UUID referenceId) throws IOException {
        Files.deleteIfExists(uploadDirectory.resolve("poses").resolve(referenceId + ".json"));
        Files.deleteIfExists(uploadDirectory.resolve("poses").resolve(referenceId + ".processing.json"));
    }

    @PreDestroy
    public void shutdown() {
        workers.shutdownNow();
    }
}
