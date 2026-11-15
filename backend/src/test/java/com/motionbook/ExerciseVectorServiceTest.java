package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import java.io.IOException;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;

class ExerciseVectorServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void rejectsWrongEmbeddingDimension() {
        ArrayNode values = mapper.createArrayNode().add(0.2).add(0.3);
        assertThrows(IOException.class, () -> ExerciseVectorService.vectorLiteral(values));
    }

    @Test
    void rejectsZeroEmbedding() {
        ArrayNode values = mapper.createArrayNode();
        for (int i = 0; i < 768; i++) values.add(0.0);
        assertThrows(IOException.class, () -> ExerciseVectorService.vectorLiteral(values));
    }

    @Test
    void normalizesEmbeddingForCosineSearch() throws Exception {
        ArrayNode values = mapper.createArrayNode();
        for (int i = 0; i < 768; i++) values.add(i == 0 ? 3.0 : i == 1 ? 4.0 : 0.0);
        String literal = ExerciseVectorService.vectorLiteral(values);
        String[] parts = literal.substring(1, literal.length() - 1).split(",");
        assertEquals(768, parts.length);
        assertEquals(0.6, Double.parseDouble(parts[0]), 0.00001);
        assertEquals(0.8, Double.parseDouble(parts[1]), 0.00001);
    }
}
