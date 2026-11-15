package com.motionbook;

import java.util.Map;
import java.util.UUID;

public interface AnalysisResultReader {
    Map<String, Object> find(UUID analysisId);
}
