package com.motionbook;

import java.math.BigInteger;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.List;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

final class SquatPrecisionProfileValidator {
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final double NORMALIZATION_STEPS_PER_PHASE = 20.0;
    private static final BigInteger ZERO = BigInteger.ZERO;
    private static final List<String> SIDES = List.of("left", "right");

    private SquatPrecisionProfileValidator() {}

    static boolean isReady(Path profilePath) {
        if (profilePath == null) return false;
        try {
            if (!Files.isRegularFile(profilePath, LinkOption.NOFOLLOW_LINKS)) return false;
            JsonNode profile = JSON.readTree(profilePath.toFile());
            if (profile == null || !profile.isObject()
                || !profile.path("exercise").isTextual()
                || !"squat".equals(profile.path("exercise").textValue())) {
                return false;
            }

            JsonNode definitions = profile.path("measurement_definitions");
            JsonNode normalizationSteps = definitions.path("normalization_steps_per_phase");
            if (!definitions.isObject()
                || !"image_pixels_x_right_y_down".equals(definitions.path("coordinate_system").asText())
                || !normalizationSteps.isNumber()
                || Double.compare(normalizationSteps.doubleValue(), NORMALIZATION_STEPS_PER_PHASE) != 0) {
                return false;
            }

            JsonNode repetitions = profile.path("repetitions");
            JsonNode completedRepetitions = profile.path("completed_repetitions");
            if (!repetitions.isArray() || repetitions.isEmpty()
                || !completedRepetitions.isIntegralNumber()
                || completedRepetitions.bigIntegerValue().compareTo(ZERO) <= 0
                || !completedRepetitions.bigIntegerValue().equals(BigInteger.valueOf(repetitions.size()))) {
                return false;
            }

            JsonNode selectedSide = profile.path("selected_side");
            return selectedSide.isTextual() && SIDES.contains(selectedSide.textValue());
        } catch (Exception invalid) {
            return false;
        }
    }
}
