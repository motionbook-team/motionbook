package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.Connection;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

class ReferenceExerciseControllerTest {
    private ReferenceExerciseController controller;
    private Connection keeper;

    @BeforeEach
    void setUp() throws Exception {
        String url = "jdbc:h2:mem:exercise_"
            + UUID.randomUUID().toString().replace('-', '_')
            + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1";
        var source = new DriverManagerDataSource(url, "sa", "");
        keeper = source.getConnection();
        ScriptUtils.executeSqlScript(
            keeper,
            new EncodedResource(new ClassPathResource("db/migration/V9__reference_exercise_catalog.sql"), StandardCharsets.UTF_8)
        );
        controller = new ReferenceExerciseController(new JdbcTemplate(source));
    }

    @AfterEach
    void tearDown() throws Exception {
        keeper.close();
    }

    @Test
    void listsOnlyExistingDatabaseCategories() {
        assertEquals(3, controller.list().size());
        assertEquals("SQUAT", controller.requireActive("squat"));
        assertEquals("스쿼트", controller.displayName("SQUAT"));
    }

    @Test
    void rejectsEmptyAndUnknownCategories() {
        assertThrows(ApiException.class, () -> controller.requireActive(" "));
        assertThrows(ApiException.class, () -> controller.requireActive("UNKNOWN"));
    }
}
