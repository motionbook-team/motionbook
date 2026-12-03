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

@Configuration(proxyBeanMethods = false)
public class AnalysisResultFallbackConfiguration {
    @Bean
    @ConditionalOnMissingBean(AnalysisResultStorage.class)
    AnalysisResultStorage fallbackAnalysisResultStorage(
        JdbcTemplate db, ObjectMapper json
    ) {
        return result -> {
            boolean scored = "SCORED".equals(result.resultKind());
            boolean observation = "OBSERVATION".equals(result.resultKind());
            if (!scored && !observation) {
                throw new IllegalArgumentException("Unsupported analysis result kind.");
            }
            if (scored && (result.score() == null
                || !Double.isFinite(result.score())
                || result.score() < 0
                || result.score() > 100
                || result.feedback() == null
                || result.feedback().isEmpty()
                || result.plankDetails() != null)) {
                throw new IllegalArgumentException("Invalid scored analysis result.");
            }
            if (observation && (!"PLANK".equals(result.exerciseId())
                || result.score() != null
                || result.resultSchemaVersion() != 1
                || result.algorithmVersion() == null
                || result.algorithmVersion().isBlank()
                || result.plankDetails() == null
                || result.feedback() == null
                || result.feedback().stream().anyMatch(value -> value == null || value.isBlank())
                || result.artifacts() == null)) {
                throw new IllegalArgumentException("Invalid observation analysis result.");
            }

            String feedback = json.writeValueAsString(result.feedback());
            String squatDetails = result.squatDetails() == null
                ? null
                : json.writeValueAsString(result.squatDetails());
            String plankDetails = result.plankDetails() == null
                ? null
                : json.writeValueAsString(result.plankDetails());
            String artifacts = json.writeValueAsString(
                result.artifacts() == null ? List.of() : result.artifacts()
            );

            int inserted = db.update("""
                INSERT INTO motionbook_analysis_results
                    (analysis_id, exercise_id, score, feedback_json, squat_details_json,
                     result_kind, result_schema_version, algorithm_version,
                     plank_details_json, artifacts_json)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb))
                ON CONFLICT (analysis_id) DO NOTHING
                """,
                result.analysisId(),
                result.exerciseId(),
                result.score(),
                feedback,
                squatDetails,
                result.resultKind(),
                result.resultSchemaVersion(),
                result.algorithmVersion(),
                plankDetails,
                artifacts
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
                    SELECT r.analysis_id, j.reference_id, r.exercise_id, r.model_family, r.model_version,
                           r.feature_schema, r.predicted_label, r.confidence,
                           r.pose_quality, r.feedback_json
                    FROM motionbook_model_results r
                    JOIN analysis_jobs j ON j.analysis_id = r.analysis_id
                    WHERE r.analysis_id = ? AND j.analysis_mode = 'MODEL_INFERENCE'
                    """, (rs, row) -> {
                    Map<String, Object> result = new LinkedHashMap<>();
                    result.put("analysisId", rs.getObject("analysis_id", UUID.class));
                result.put("referenceId", rs.getObject("reference_id", UUID.class));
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
                SELECT r.analysis_id, j.reference_id, r.exercise_id, r.score, r.feedback_json,
                       r.squat_details_json, r.result_kind, r.result_schema_version,
                       r.algorithm_version, r.plank_details_json, r.artifacts_json,
                       j.analysis_mode
                FROM motionbook_analysis_results r
                JOIN analysis_jobs j ON j.analysis_id = r.analysis_id
                WHERE r.analysis_id = ?
                """, (rs, row) -> {
                Map<String, Object> result = new LinkedHashMap<>();
                result.put("analysisId", rs.getObject("analysis_id", UUID.class));
                result.put("referenceId", rs.getObject("reference_id", UUID.class));
                result.put("exerciseId", rs.getString("exercise_id"));
                result.put("analysisMode", rs.getString("analysis_mode"));
                result.put("score", rs.getObject("score", Double.class));
                result.put("resultKind", rs.getString("result_kind"));
                result.put("resultSchemaVersion", rs.getInt("result_schema_version"));
                result.put("algorithmVersion", rs.getString("algorithm_version"));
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
                String plankDetails = rs.getString("plank_details_json");
                if (plankDetails != null) {
                    result.put(
                        "plankDetails",
                        json.readValue(
                            plankDetails,
                            new TypeReference<Map<String, Object>>() {}
                        )
                    );
                }
                result.put(
                    "artifacts",
                    json.readValue(
                        rs.getString("artifacts_json"),
                        new TypeReference<List<Map<String, Object>>>() {}
                    )
                );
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
