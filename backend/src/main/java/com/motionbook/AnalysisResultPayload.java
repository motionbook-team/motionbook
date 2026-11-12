package com.motionbook;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Validated FastAPI result passed to the result-storage owner. */
public record AnalysisResultPayload(
    UUID analysisId,
    String exerciseId,
    double score,
    List<String> feedback,
    Map<String, Object> squatDetails
) {}
