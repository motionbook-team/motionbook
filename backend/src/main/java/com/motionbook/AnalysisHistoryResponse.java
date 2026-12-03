package com.motionbook;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record AnalysisHistoryResponse(List<Item> items, int page, int size, boolean hasMore) {
    public record Item(
        UUID analysisId,
        String exerciseId,
        String analysisMode,
        String status,
        Instant createdAt,
        Instant finishedAt,
        Double score,
        String resultKind,
        UUID referenceId
    ) {}
}
