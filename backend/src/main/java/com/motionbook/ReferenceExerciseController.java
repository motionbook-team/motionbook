package com.motionbook;

import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Read-only exercise taxonomy. New categories are created only by administrator classification. */
@RestController
@RequestMapping("/api/reference-exercises")
public class ReferenceExerciseController {
    private final JdbcTemplate db;

    public ReferenceExerciseController(JdbcTemplate db) {
        this.db = db;
    }

    public record Exercise(String exerciseId, String name, String description) {}

    @GetMapping
    public List<Exercise> list() {
        return db.query("""
            SELECT exercise_id, name, description
            FROM reference_exercises
            WHERE active = TRUE
            ORDER BY name
            """, (rs, row) -> new Exercise(
                rs.getString("exercise_id"),
                rs.getString("name"),
                rs.getString("description")
            ));
    }

    public String displayName(String candidate) {
        String id = requireActive(candidate);
        return db.queryForObject(
            "SELECT name FROM reference_exercises WHERE exercise_id = ?",
            String.class,
            id
        );
    }

    public String requireActive(String candidate) {
        if (candidate == null || candidate.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "운동 종목을 선택해 주세요.");
        }
        String code = candidate.trim().toUpperCase(Locale.ROOT);
        Integer count = db.queryForObject("""
            SELECT COUNT(*) FROM reference_exercises
            WHERE exercise_id = ? AND active = TRUE
            """, Integer.class, code);
        if (count == null || count == 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "운동 종목을 찾을 수 없습니다.");
        }
        return code;
    }
}
