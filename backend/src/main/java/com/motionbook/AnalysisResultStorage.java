package com.motionbook;

/**
 * Integration boundary for service C (analysis result storage).
 * Service C supplies a Spring bean implementing this interface.
 * An analysis is COMPLETED only after this method returns successfully.
 */
public interface AnalysisResultStorage {
    void save(AnalysisResultPayload result);
}
