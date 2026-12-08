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
                WITH v AS (SELECT CAST(? AS uuid) AS analysis_id, CAST(? AS varchar) AS exercise_id,
                    CAST(? AS double precision) AS score, CAST(? AS text) AS feedback_json,
                    CAST(? AS text) AS squat_details_json, CAST(? AS varchar) AS result_kind,
                    CAST(? AS integer) AS result_schema_version, CAST(? AS varchar) AS algorithm_version,
                    CAST(? AS jsonb) AS plank_details_json, CAST(? AS jsonb) AS artifacts_json)
                UPDATE analysis_jobs j SET result_exercise_id=v.exercise_id, result_score=v.score,
                    result_feedback_json=v.feedback_json, result_squat_details_json=v.squat_details_json,
                    result_result_kind=v.result_kind, result_result_schema_version=v.result_schema_version,
                    result_algorithm_version=v.algorithm_version, result_plank_details_json=v.plank_details_json,
                    result_artifacts_json=v.artifacts_json, result_created_at=now()
                FROM v WHERE j.analysis_id=v.analysis_id AND j.result_feedback_json IS NULL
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
                    SELECT analysis_id, reference_id, result_exercise_id AS exercise_id,
                           result_model_family AS model_family, result_model_version AS model_version,
                           result_feature_schema AS feature_schema, result_predicted_label AS predicted_label,
                           result_confidence AS confidence, result_pose_quality AS pose_quality,
                           result_feedback_json AS feedback_json
                    FROM analysis_jobs
                    WHERE analysis_id = ? AND analysis_mode = 'MODEL_INFERENCE'
                      AND result_result_kind = 'MODEL_INFERENCE'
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
                SELECT analysis_id, reference_id, result_exercise_id AS exercise_id,
                       result_score AS score, result_feedback_json AS feedback_json,
                       result_squat_details_json AS squat_details_json,
                       result_result_kind AS result_kind,
                       result_result_schema_version AS result_schema_version,
                       result_algorithm_version AS algorithm_version,
                       result_plank_details_json AS plank_details_json,
                       result_artifacts_json AS artifacts_json, analysis_mode
                FROM analysis_jobs
                WHERE analysis_id = ? AND result_feedback_json IS NOT NULL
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
