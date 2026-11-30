package com.motionbook;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public record AnalysisResultPayload(
    UUID analysisId,
    String exerciseId,
    Double score,
    List<String> feedback,
    Map<String, Object> squatDetails,
    String resultKind,
    int resultSchemaVersion,
    String algorithmVersion,
    Map<String, Object> plankDetails,
    List<Map<String, Object>> artifacts
) {
    public AnalysisResultPayload(
        UUID analysisId,
        String exerciseId,
        Double score,
        List<String> feedback,
        Map<String, Object> squatDetails
    ) {
        this(analysisId, exerciseId, score, feedback, squatDetails,
            "SCORED", 1, "legacy-scored-v1", null, List.of());
    }

    public static AnalysisResultPayload observation(
        UUID analysisId,
        String exerciseId,
        List<String> feedback,
        String algorithmVersion,
        int resultSchemaVersion,
        Map<String, Object> plankDetails,
        List<Map<String, Object>> artifacts
    ) {
        return new AnalysisResultPayload(
            analysisId,
            exerciseId,
            null,
            feedback,
            null,
            "OBSERVATION",
            resultSchemaVersion,
            algorithmVersion,
            plankDetails,
            artifacts
        );
    }
}
