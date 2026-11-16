package com.motionbook;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/** Local fallback until the result-storage owner supplies the integration bean. */
@Configuration(proxyBeanMethods = false)
public class AnalysisResultFallbackConfiguration {
    @Bean
    @ConditionalOnMissingBean(AnalysisResultStorage.class)
    AnalysisResultStorage fallbackAnalysisResultStorage(
        JdbcTemplate db, ObjectMapper json
    ) {
        return result -> {
            if (!Double.isFinite(result.score())
                || result.score() < 0
                || result.score() > 100
                || result.feedback() == null
                || result.feedback().isEmpty()) {
                throw new IllegalArgumentException("Invalid analysis result.");
            }

            String feedback = json.writeValueAsString(result.feedback());
            String details = result.squatDetails() == null
                ? null
                : json.writeValueAsString(result.squatDetails());

            int inserted = db.update("""
                INSERT INTO motionbook_analysis_results
                    (analysis_id, exercise_id, score, feedback_json, squat_details_json)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (analysis_id) DO NOTHING
                """,
                result.analysisId(),
                result.exerciseId(),
                result.score(),
                feedback,
                details
            );
            if (inserted != 1) {
                throw new IllegalStateException("Analysis result already exists.");
            }
        };
    }

    @Bean
    AnalysisResultReader analysisResultReader(JdbcTemplate db, ObjectMapper json) {
        return id -> {
            String mode = db.queryForObject(
                "SELECT analysis_mode FROM analysis_jobs WHERE analysis_id = ?",
                String.class, id
            );
            if ("MODEL_INFERENCE".equals(mode)) {
                List<Map<String, Object>> modelRows = db.query("""
                    SELECT r.analysis_id, r.exercise_id, r.model_family, r.model_version,
                           r.feature_schema, r.predicted_label, r.confidence,
                           r.pose_quality, r.feedback_json
                    FROM motionbook_model_results r
                    JOIN analysis_jobs j ON j.analysis_id = r.analysis_id
                    WHERE r.analysis_id = ? AND j.analysis_mode = 'MODEL_INFERENCE'
                    """, (rs, row) -> {
                    Map<String, Object> result = new LinkedHashMap<>();
                    result.put("analysisId", rs.getObject("analysis_id", UUID.class));
                    result.put("analysisMode", "MODEL_INFERENCE");
                    result.put("exerciseId", rs.getString("exercise_id"));
                    result.put("modelFamily", rs.getString("model_family"));
                    result.put("modelVersion", rs.getString("model_version"));
                    result.put("featureSchema", rs.getString("feature_schema"));
                    result.put("predictedLabel", rs.getString("predicted_label"));
                    result.put("confidence", rs.getDouble("confidence"));
                    result.put("poseQuality", rs.getDouble("pose_quality"));
                    result.put("feedback", json.readValue(
                        rs.getString("feedback_json"), new TypeReference<List<String>>() {}
                    ));
                    return result;
                }, id);
                if (modelRows.isEmpty()) {
                    throw new ApiException(
                        org.springframework.http.HttpStatus.NOT_FOUND,
                        "Model inference result has not been saved."
                    );
                }
                return modelRows.get(0);
            }
            List<Map<String, Object>> rows = db.query("""
                SELECT r.analysis_id, r.exercise_id, r.score, r.feedback_json,
                       r.squat_details_json, j.analysis_mode
                FROM motionbook_analysis_results r
                JOIN analysis_jobs j ON j.analysis_id = r.analysis_id
                WHERE r.analysis_id = ?
                """, (rs, row) -> {
                Map<String, Object> result = new LinkedHashMap<>();
                result.put("analysisId", rs.getObject("analysis_id", UUID.class));
                result.put("exerciseId", rs.getString("exercise_id"));
                result.put("analysisMode", rs.getString("analysis_mode"));
                result.put("score", rs.getDouble("score"));
                result.put(
                    "feedback",
                    json.readValue(
                        rs.getString("feedback_json"),
                        new TypeReference<List<String>>() {}
                    )
                );

                String squatDetails = rs.getString("squat_details_json");
                if (squatDetails != null) {
                    result.put(
                        "squatDetails",
                        json.readValue(
                            squatDetails,
                            new TypeReference<Map<String, Object>>() {}
                        )
                    );
                }
                return result;
            }, id);

            if (rows.isEmpty()) {
                throw new ApiException(
                    org.springframework.http.HttpStatus.NOT_FOUND,
                    "Analysis result has not been saved."
                );
            }
            return rows.get(0);
        };
    }
}
