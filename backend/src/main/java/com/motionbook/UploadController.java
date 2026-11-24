package com.motionbook;

import com.motionbook.auth.CurrentMember;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.file.Path;
import java.util.UUID;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

/**
 * Serves original videos for authenticated owners of formal analysis jobs.
 * Legacy upload creation is rejected by LegacyUploadRetirementFilter.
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
