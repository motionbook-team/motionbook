package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class SquatPrecisionProfileValidatorTest {
    @TempDir Path root;

    @Test
    void acceptsAnEligibleSquatProfile() throws Exception {
        Path profile = writeProfile("""
            {"exercise":"squat","completed_repetitions":2,"repetitions":[{"rep":1},{"rep":2}]}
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
        Path profile = writeProfile("""
            {"exercise":"pushup","completed_repetitions":2,"repetitions":[{"rep":1}]}
            """);

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsAProfileWithoutCompletedRepetitions() throws Exception {
        Path profile = writeProfile("""
            {"exercise":"squat","completed_repetitions":0,"repetitions":[{"rep":1}]}
            """);

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsAProfileWithEmptyRepetitions() throws Exception {
        Path profile = writeProfile("""
            {"exercise":"squat","completed_repetitions":2,"repetitions":[]}
            """);

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    @Test
    void rejectsAProfileWithNonArrayRepetitions() throws Exception {
        Path profile = writeProfile("""
            {"exercise":"squat","completed_repetitions":2,"repetitions":{}}
            """);

        assertFalse(SquatPrecisionProfileValidator.isReady(profile));
    }

    private Path writeProfile(String content) throws Exception {
        Path directory = Files.createDirectories(root.resolve("precision-squat-profiles"));
        Path profile = directory.resolve("reference.json");
        Files.writeString(profile, content);
        return profile;
    }
}
