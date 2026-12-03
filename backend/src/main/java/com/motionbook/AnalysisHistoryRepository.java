package com.motionbook;

import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class AnalysisHistoryRepository {
    private final JdbcTemplate db;
    public AnalysisHistoryRepository(JdbcTemplate db) { this.db = db; }

    public AnalysisHistoryResponse mine(UUID memberId, int page, int size) {
        if (memberId == null) throw new IllegalArgumentException("A verified member is required");
        if (page < 0 || size < 1 || size > 50)
            throw new ApiException(HttpStatus.BAD_REQUEST, "조회 조건을 확인해 주세요.");
        var rows = db.query("""
            SELECT j.analysis_id, COALESCE(r.exercise_id, u.exercise_id) AS exercise_id,
                   j.analysis_mode, j.status, j.created_at, j.finished_at, r.score,
                   r.result_kind, j.reference_id
            FROM analysis_jobs j
            JOIN user_video_uploads u ON u.upload_id = j.upload_id
            LEFT JOIN motionbook_analysis_results r ON r.analysis_id = j.analysis_id
            WHERE j.user_id = ? AND j.analysis_mode IN ('COMMON_COMPARISON', 'PRECISION')
              AND NOT (
                  j.analysis_mode = 'COMMON_COMPARISON'
                  AND COALESCE(r.exercise_id, u.exercise_id, '') = 'SQUAT'
              )
            ORDER BY j.created_at DESC, j.analysis_id DESC
            LIMIT ? OFFSET ?
            """, (row, index) -> {
                double value = row.getDouble("score");
                Double score = row.wasNull() ? null : value;
                Timestamp finished = row.getTimestamp("finished_at");
                return new AnalysisHistoryResponse.Item(row.getObject("analysis_id", UUID.class),
                    row.getString("exercise_id"), row.getString("analysis_mode"), row.getString("status"),
                    row.getTimestamp("created_at").toInstant(), finished == null ? null : finished.toInstant(),
                    score, row.getString("result_kind"), row.getObject("reference_id", UUID.class));
            }, memberId, size + 1, (long) page * size);
        return new AnalysisHistoryResponse(List.copyOf(rows.subList(0, Math.min(size, rows.size()))),
            page, size, rows.size() > size);
    }
}
