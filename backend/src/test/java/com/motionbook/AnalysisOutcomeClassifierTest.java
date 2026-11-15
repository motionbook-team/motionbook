package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpServerErrorException;

class AnalysisOutcomeClassifierTest {
    private static HttpClientErrorException invalidVideo(String code) {
        return HttpClientErrorException.create(
            HttpStatusCode.valueOf(422), "Unprocessable",
            HttpHeaders.EMPTY, ("{\"code\":\"" + code + "\"}").getBytes(StandardCharsets.UTF_8),
            StandardCharsets.UTF_8
        );
    }

    @Test
    void knownNonComparableOutcomesAreNotSystemFailures() {
        for (String code : new String[]{
            "NOT_COMPARABLE", "POSE_NOT_DETECTED", "VIEW_MISMATCH", "VIDEO_REJECTED"
        }) {
            var result = AnalysisOutcomeClassifier.classify(invalidVideo(code));
            assertEquals("NOT_COMPARABLE", result.status());
            assertEquals(code, result.code());
            assertFalse(result.message().isBlank());
        }
    }

    @Test
    void invalidRequestCannotMasqueradeAsNonComparable() {
        var result = AnalysisOutcomeClassifier.classify(invalidVideo("INVALID_INPUT"));
        assertEquals("FAILED", result.status());
        assertEquals("INVALID_INPUT", result.code());
    }

    @Test
    void unknownOrMissingRejectionCodesRemainFailures() {
        assertEquals("FAILED", AnalysisOutcomeClassifier.classify(invalidVideo("OTHER")).status());
        assertEquals("FAILED", AnalysisOutcomeClassifier.classify(invalidVideo("")).status());
    }

    @Test
    void serviceErrorsRemainFailures() {
        var exception = HttpServerErrorException.create(
            HttpStatusCode.valueOf(503), "Busy", HttpHeaders.EMPTY,
            "{\"code\":\"BUSY\"}".getBytes(StandardCharsets.UTF_8), StandardCharsets.UTF_8
        );
        var result = AnalysisOutcomeClassifier.classify(exception);
        assertEquals("FAILED", result.status());
        assertEquals("AI_BUSY", result.code());
    }
}
