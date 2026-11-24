package com.motionbook;

import com.motionbook.auth.CurrentMember;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.file.Path;
import java.util.UUID;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/**
 * 사용자 운동 영상 업로드를 담당합니다.
 *
 * 운동 종목과 파일을 함께 전달받고, 업로드 성공 시 고유한 번호를 반환합니다.
 * 사용자의 운동 영상 저장과 실제 AI 자세 분석은 서로 다른 단계입니다.
 *
 * 로그인은 유제훈 담당 서버가 연결되기 전이며, 현재 localhost 전용입니다.
 */
@RestController
@RequestMapping("/api/uploads")
public class UploadController {
    private final VideoFiles files;
    private final JdbcTemplate db;
    private final CurrentMember current;

    public UploadController(VideoFiles files, JdbcTemplate db, CurrentMember current) {
        this.files = files;
        this.db = db;
        this.current = current;
    }

    public record UploadReceipt(
        UUID uploadId, String exerciseId, String originalFileName,
        double durationSeconds, String status
    ) {}

    /** 운동 종류를 먼저 검사하고 원본 영상을 서버에 저장합니다. */
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public UploadReceipt submit(
        @RequestParam String exerciseId,
        @RequestParam MultipartFile video
    ) throws IOException {
        String exercise = ExerciseController.requireExercise(exerciseId);
        UUID id = UUID.randomUUID();
        VideoFiles.Saved saved = files.save(video, id, "submissions/" + exercise);
        try {
            // 영상 원본은 폴더에, 어떤 운동을 올렸는지와 파일 정보는 DB에 보관합니다.
            db.update("""
                INSERT INTO user_video_uploads
                    (upload_id, exercise_id, original_file_name, duration_seconds)
                VALUES (?, ?, ?, ?)
                """, id, exercise, saved.originalName(), saved.durationSeconds());
        } catch (RuntimeException ex) {
            // DB 저장에 실패하면 원본 영상만 남지 않도록 함께 정리합니다.
            files.delete(id, "submissions/" + exercise);
            throw ex;
        }
        return new UploadReceipt(
            id, exercise, saved.originalName(), saved.durationSeconds(), "UPLOADED"
        );
    }

    /** Only the authenticated owner of a formal analysis may read its original upload. */
    @GetMapping("/{exerciseId}/{uploadId}/video")
    public ResponseEntity<Resource> preview(
        @PathVariable String exerciseId,
        @PathVariable UUID uploadId,
        HttpServletRequest request
    ) {
        UUID memberId = current.require(request).memberId();
        String exercise = ExerciseController.requireExercise(exerciseId);
        var modes = db.queryForList("""
            SELECT DISTINCT j.analysis_mode
            FROM user_video_uploads u JOIN analysis_jobs j ON j.upload_id = u.upload_id
            WHERE u.upload_id = ? AND u.exercise_id = ? AND j.user_id = ?
              AND j.analysis_mode IN ('COMMON_COMPARISON', 'PRECISION')
              AND NOT EXISTS (
                  SELECT 1 FROM analysis_jobs other
                  WHERE other.upload_id = u.upload_id
                    AND (other.user_id IS NULL OR other.user_id <> ?)
              )
            """, String.class, uploadId, exercise, memberId, memberId);
        if (modes.size() != 1) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Video not found.");
        }
        String group = "PRECISION".equals(modes.get(0)) ? "submissions/precision" : "submissions/common";
        Path file = files.find(uploadId, group);
        String name = file.getFileName().toString();
        String type = name.endsWith(".webm") ? "video/webm"
            : name.endsWith(".mov") ? "video/quicktime" : "video/mp4";
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(type))
            .header(HttpHeaders.CONTENT_DISPOSITION, "inline")
            .cacheControl(CacheControl.noStore())
            .body(new FileSystemResource(file));
    }
}
