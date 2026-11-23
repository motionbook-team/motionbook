package com.motionbook;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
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
        requireCompleted(memberStatuses(analysisId, memberId, true));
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
