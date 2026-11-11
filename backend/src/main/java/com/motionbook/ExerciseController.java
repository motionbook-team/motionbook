package com.motionbook;

import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

/**
 * 운동 목록은 이미 세 종목으로 확정되어 있으므로 DB를 만들지 않습니다.
 * exerciseId에는 UUID가 아닌 PUSHUP / SQUAT / PLANK 코드를 사용합니다.
 */
@RestController
@RequestMapping("/api/exercises")
public class ExerciseController {
    private static final List<Map<String, String>> EXERCISES = List.of(
        Map.of("exerciseId", "PUSHUP", "name", "푸시업", "description", "상체와 코어 운동"),
        Map.of("exerciseId", "SQUAT", "name", "스쿼트", "description", "하체 운동"),
        Map.of("exerciseId", "PLANK", "name", "플랭크", "description", "코어 지구력 운동")
    );

    /** 라이브러리 카드가 사용하는 운동 목록 API */
    @GetMapping
    public List<Map<String, String>> all() {
        return EXERCISES;
    }

    /** 운동 상세 페이지가 사용하는 단일 운동 API */
    @GetMapping("/{exerciseId}")
    public Map<String, String> one(@PathVariable String exerciseId) {
        return EXERCISES.stream()
            .filter(item -> item.get("exerciseId").equals(exerciseId.toUpperCase()))
            .findFirst()
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "존재하지 않는 운동입니다."));
    }

    /** 존재하지 않는 운동 코드가 영상에 저장되지 않도록 공통 검사합니다. */
    static String requireExercise(String code) {
        if (code == null) throw new ApiException(HttpStatus.BAD_REQUEST, "운동을 선택해 주세요.");
        String normalized = code.toUpperCase();
        if (EXERCISES.stream().noneMatch(item -> item.get("exerciseId").equals(normalized))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "지원하지 않는 운동 종류입니다.");
        }
        return normalized;
    }
}
