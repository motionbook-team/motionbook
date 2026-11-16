package com.motionbook;

import java.util.Set;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.databind.ObjectMapper;

/** Maps explicit AI rejection reasons to user outcomes without guessing from HTTP 422 alone. */
final class AnalysisOutcomeClassifier {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Set<String> UNCOMPARABLE = Set.of(
        "NOT_COMPARABLE", "POSE_NOT_DETECTED", "VIEW_MISMATCH", "VIDEO_REJECTED"
    );

    record Rejection(String status, String code, String message) {}

    private AnalysisOutcomeClassifier() {}

    static Rejection classify(RestClientResponseException error) {
        int http = error.getStatusCode().value();
        String aiCode = "";
        try {
            var tree = JSON.readTree(error.getResponseBodyAsString());
            if (tree != null && tree.hasNonNull("code")) {
                aiCode = tree.get("code").asText("");
            }
        } catch (RuntimeException ignored) {
            // Missing or malformed server errors are system failures, never comparability judgments.
        }
        if (http == 422 && UNCOMPARABLE.contains(aiCode)) {
            String guidance = switch (aiCode) {
                case "POSE_NOT_DETECTED" -> "관절을 충분히 인식하지 못했습니다. 전신이 보이도록 다시 촬영해 주세요.";
                case "VIEW_MISMATCH" -> "기준 영상과 촬영 방향이 다릅니다. 카메라 각도를 맞춰 주세요.";
                case "VIDEO_REJECTED" -> "영상에서 비교 가능한 움직임을 확인하지 못했습니다. 다시 촬영해 주세요.";
                default -> "유효한 동작 비교 구간을 확인하지 못했습니다. 다시 촬영해 주세요.";
            };
            return new Rejection("NOT_COMPARABLE", aiCode, guidance);
        }
        if (http == 503) {
            return new Rejection("FAILED", "AI_BUSY", "AI 분석 서버를 지금 사용할 수 없습니다.");
        }
        if (http == 422) {
            return new Rejection("FAILED",
                Set.of("INVALID_INPUT", "MODEL_MISMATCH", "PROFILE_OUTDATED").contains(aiCode)
                    ? aiCode : "AI_INVALID_INPUT",
                "분석 요청이나 기준 데이터에 문제가 발생했습니다. 다시 시도해 주세요.");
        }
        return new Rejection("FAILED", "AI_SERVER_ERROR", "AI 분석 중 서버 오류가 발생했습니다.");
    }
}
