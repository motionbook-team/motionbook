package com.motionbook;

import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

final class SquatPrecisionProfileValidator {
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private SquatPrecisionProfileValidator() {}

    static boolean isReady(Path profilePath) {
        if (profilePath == null) return false;
        try {
            if (!Files.isRegularFile(profilePath, LinkOption.NOFOLLOW_LINKS)) return false;
            JsonNode profile = JSON.readTree(profilePath.toFile());
            return profile != null
                && profile.isObject()
                && "squat".equals(profile.path("exercise").asText())
                && profile.path("completed_repetitions").asInt(0) > 0
                && profile.path("repetitions").isArray()
                && !profile.path("repetitions").isEmpty();
        } catch (Exception invalid) {
            return false;
        }
    }
}
