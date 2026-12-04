package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class SquatPrecisionProfileValidatorTest {
    @TempDir Path root;

    @Test
    void acceptsAProfileMatchingThePythonReaderContract() throws Exception {
        Path profile = writeProfile("""
            {
              "exercise":"squat",
              "selected_side":"left",
              "completed_repetitions":2,
              "measurement_definitions":{
                "coordinate_system":"image_pixels_x_right_y_down",
                "normalization_steps_per_phase":20.0
              },
              "repetitions":[{"rep":1},{"rep":2}]
            }
            """);

        assertTrue(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsAMissingProfile() {
        assertFalse(SquatPrecisionProfileValidator.isReady(root.resolve("missing.json")));
    }

    @Test
    void rejectsMalformedJson() throws Exception {
        Path profile = writeProfile("{");

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsAProfileForAnotherExercise() throws Exception {
        Path profile = writeProfile(validProfile().replace("\"squat\"", "\"pushup\""));

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsMissingMeasurementDefinitions() throws Exception {
        Path profile = writeProfile(validProfile().replace(
            "\"measurement_definitions\":{\"coordinate_system\":\"image_pixels_x_right_y_down\",\"normalization_steps_per_phase\":20},", ""
        ));

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsAnUnsupportedCoordinateSystem() throws Exception {
        Path profile = writeProfile(validProfile().replace(
            "image_pixels_x_right_y_down", "image_pixels_y_up_x_right"
        ));

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsAnUnsupportedNormalizationStepCount() throws Exception {
        Path profile = writeProfile(validProfile().replace(
            "\"normalization_steps_per_phase\":20", "\"normalization_steps_per_phase\":19"
        ));

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsACompletedCountThatDoesNotMatchTheRepetitionArray() throws Exception {
        Path profile = writeProfile(validProfile().replace(
            "\"completed_repetitions\":2", "\"completed_repetitions\":1"
        ));

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsAStringInsteadOfAnIntegerCompletedCount() throws Exception {
        Path profile = writeProfile(validProfile().replace(
            "\"completed_repetitions\":2", "\"completed_repetitions\":\"2\""
        ));

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsAProfileWithoutCompletedRepetitions() throws Exception {
        Path profile = writeProfile(validProfile().replace(
            "\"completed_repetitions\":2", "\"completed_repetitions\":0"
        ));

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsAProfileWithEmptyRepetitions() throws Exception {
        Path profile = writeProfile(validProfile().replace(
            "\"repetitions\":[{\"rep\":1},{\"rep\":2}]", "\"repetitions\":[]"
        ));

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsAProfileWithNonArrayRepetitions() throws Exception {
        Path profile = writeProfile(validProfile().replace(
            "\"repetitions\":[{\"rep\":1},{\"rep\":2}]", "\"repetitions\":{}"
        ));

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsAnInvalidSelectedSide() throws Exception {
        Path profile = writeProfile(validProfile().replace(
            "\"selected_side\":\"left\"", "\"selected_side\":\"front\""
        ));

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    private String validProfile() {
        return """
            {"exercise":"squat","selected_side":"left","completed_repetitions":2,
             "measurement_definitions":{"coordinate_system":"image_pixels_x_right_y_down","normalization_steps_per_phase":20},
             "repetitions":[{"rep":1},{"rep":2}]}
            """;
    }

    private Path writeProfile(String content) throws Exception {
        Path directory = Files.createDirectories(root.resolve("precision-squat-profiles"));
        Path profile = directory.resolve("reference.json");
        Files.writeString(profile, content);
        return profile;
    }
}
