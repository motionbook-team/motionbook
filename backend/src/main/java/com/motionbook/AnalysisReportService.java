package com.motionbook;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Service
public class AnalysisReportService {
    private final JdbcTemplate db;
    private final AnalysisResultReader reader;
    private final ObjectMapper mapper;
    private final Path uploadRoot;

    public AnalysisReportService(
        JdbcTemplate db, AnalysisResultReader reader, ObjectMapper mapper,
        @Value("${motionbook.upload-dir:uploads}") String uploadDir
    ) {
        this.db = db;
        this.reader = reader;
        this.mapper = mapper;
        this.uploadRoot = Path.of(uploadDir).toAbsolutePath().normalize();
    }

    Map<String, Object> memberResult(UUID analysisId, UUID memberId) {
        List<MemberResultAccess> access = memberResultAccess(analysisId, memberId);
        if (access.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "분석 요청을 찾을 수 없습니다.");
        }
        MemberResultAccess item = access.get(0);
        boolean completed = "COMPLETED".equals(item.status());
        boolean plankNotComparable = "NOT_COMPARABLE".equals(item.status())
            && "PRECISION".equals(item.analysisMode())
            && "PLANK".equals(item.exerciseId())
            && "OBSERVATION".equals(item.resultKind());
        if (!completed && !plankNotComparable) {
            throw new ApiException(HttpStatus.CONFLICT, "Analysis is not completed.");
        }
        return reader.find(analysisId);
    }

    Map<String, Object> studioResult(UUID analysisId) {
        requireCompleted(db.queryForList("""
            SELECT status FROM analysis_jobs
            WHERE analysis_id = ? AND analysis_mode = 'MODEL_INFERENCE' AND user_id IS NULL
            """, String.class, analysisId));
        return reader.find(analysisId);
    }

    Map<String, Object> commonDetails(UUID analysisId, UUID memberId) throws IOException {
        requireCompleted(memberStatuses(analysisId, memberId, false));
        Path result = uploadRoot.resolve("analysis-runs").resolve(analysisId.toString())
            .resolve("common-result.json");
        if (!Files.isRegularFile(result)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Common comparison details are unavailable.");
        }
        return mapper.readValue(result.toFile(), new TypeReference<>() {});
    }

    record ArtifactFile(Path path, String mediaType) {}

    ArtifactFile memberArtifact(UUID analysisId, UUID memberId, String artifactKey) throws IOException {
        Map<String, Object> result = memberResult(analysisId, memberId);
        if (!"PLANK".equals(result.get("exerciseId"))
            || !"OBSERVATION".equals(result.get("resultKind"))) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Analysis artifact not found.");
        }
        String fileName = switch (artifactKey) {
            case "SETS" -> "sets.csv";
            case "REFERENCE_DEFINITIONS" -> "references.csv";
            case "EVENT_CANDIDATES" -> "events.csv";
            case "SUPPORT_TIMELINE" -> "frames.csv";
            case "FEATURE_TIMELINE" -> "posture.csv";
            case "ANNOTATED_VIDEO" -> "analysis.mp4";
            case "FEATURE_TIMESERIES" -> "features-timeseries.png";
            default -> null;
        };
        if (fileName == null || !(result.get("artifacts") instanceof List<?> artifacts)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Analysis artifact not found.");
        }
        Map<?, ?> metadata = artifacts.stream()
            .filter(item -> item instanceof Map<?, ?> map && artifactKey.equals(map.get("key")))
            .map(item -> (Map<?, ?>) item)
            .findFirst()
            .orElse(null);
        if (metadata == null || !(metadata.get("sizeBytes") instanceof Number size)
            || !(metadata.get("sha256") instanceof String expectedHash)
            || !(metadata.get("mediaType") instanceof String mediaType)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Analysis artifact not found.");
        }
        Path runDirectory = uploadRoot.resolve("runs").resolve(analysisId.toString()).normalize();
        Path analysisDirectory = runDirectory.resolve("analysis").normalize();
        Path file = analysisDirectory.resolve(fileName).normalize();
        if (!file.startsWith(analysisDirectory)
            || Files.isSymbolicLink(runDirectory)
            || Files.isSymbolicLink(analysisDirectory)
            || Files.isSymbolicLink(file)
            || !Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)
            || !file.toRealPath().equals(file)
            || Files.size(file) != size.longValue()
            || !sha256(file).equals(expectedHash)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Analysis artifact not found.");
        }
        return new ArtifactFile(file, mediaType);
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

    private record MemberResultAccess(
        String status, String analysisMode, String exerciseId, String resultKind
    ) {}

    private List<MemberResultAccess> memberResultAccess(UUID analysisId, UUID memberId) {
        return db.query("""
            SELECT j.status, j.analysis_mode,
                   COALESCE(r.exercise_id, u.exercise_id) AS exercise_id,
                   r.result_kind
            FROM analysis_jobs j
            JOIN user_video_uploads u ON u.upload_id = j.upload_id
            LEFT JOIN motionbook_analysis_results r ON r.analysis_id = j.analysis_id
            WHERE j.analysis_id = ? AND j.user_id = ?
              AND j.analysis_mode IN ('COMMON_COMPARISON', 'PRECISION')
            """, (rs, row) -> new MemberResultAccess(
                rs.getString("status"),
                rs.getString("analysis_mode"),
                rs.getString("exercise_id"),
                rs.getString("result_kind")
            ), analysisId, memberId);
    }

    private List<String> memberStatuses(UUID analysisId, UUID memberId, boolean includePrecision) {
        return db.queryForList("""
            SELECT status FROM analysis_jobs
            WHERE analysis_id = ? AND user_id = ?
              AND (analysis_mode = 'COMMON_COMPARISON' OR (? AND analysis_mode = 'PRECISION'))
            """, String.class, analysisId, memberId, includePrecision);
    }

    private void requireCompleted(List<String> statuses) {
        if (statuses.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "분석 요청을 찾을 수 없습니다.");
        }
        if (!"COMPLETED".equals(statuses.get(0))) {
            throw new ApiException(HttpStatus.CONFLICT, "Analysis is not completed.");
        }
    }
}
