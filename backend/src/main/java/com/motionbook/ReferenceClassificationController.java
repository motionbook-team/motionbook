package com.motionbook;

import com.motionbook.auth.CurrentMember;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Admin-only tools for assigning the database exercise taxonomy to YOLO-ready videos. */
@RestController
@RequestMapping("/api")
public class ReferenceClassificationController {
    private final ReferenceClassificationService classifications;
    private final AdminReviewAccess access;
    private final GeminiExerciseClassifier gemini;
    private final ExerciseVectorService vectors;
    private final VideoCatalog catalog;
    private final VideoFiles files;
    private final PoseAnalysisService pose;
    private final CurrentMember current;
    private final JdbcTemplate db;

    public ReferenceClassificationController(
        ReferenceClassificationService classifications,
        AdminReviewAccess access,
        GeminiExerciseClassifier gemini,
        ExerciseVectorService vectors,
        VideoCatalog catalog,
        VideoFiles files,
        PoseAnalysisService pose,
        CurrentMember current,
        JdbcTemplate db
    ) {
        this.classifications = classifications;
        this.access = access;
        this.gemini = gemini;
        this.vectors = vectors;
        this.catalog = catalog;
        this.files = files;
        this.pose = pose;
        this.current = current;
        this.db = db;
    }

    @GetMapping("/admin/reference-classifications")
    public List<ReferenceClassificationService.Item> list(HttpServletRequest request) {
        access.requireAdmin(request, false);
        return classifications.list();
    }

    @PatchMapping("/admin/reference-classifications/{id}")
    public ReferenceClassificationService.Classification classify(
        @PathVariable UUID id,
        @RequestBody ReferenceClassificationService.Decision decision,
        HttpServletRequest request
    ) {
        UUID adminId = access.requireAdmin(request, true);
        ReferenceClassificationService.Classification saved =
            classifications.classify(id, adminId, decision);
        if ("SQUAT".equals(saved.familyCode())) {
            pose.prepareSquatPrecisionProfile(id, files.find(id, "references"));
        }
        VideoCatalog.ReferenceVideo video = catalog.require(id);
        Path source = files.find(id, "references");
        String description = saved.aiMovementSummary() == null
            ? saved.displayName()
            : saved.displayName() + ": " + saved.aiMovementSummary();
        vectors.ensureIndexedAsync(id, source, description, video.durationSeconds());
        return saved;
    }

    @PostMapping("/admin/reference-classifications/{id}/suggestion")
    public void suggest(@PathVariable UUID id, HttpServletRequest request) {
        access.requireAdmin(request, true);
        VideoCatalog.ReferenceVideo video = catalog.require(id);
        if (!"READY".equals(video.processingStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "YOLO 검토가 완료된 영상만 분류 제안을 요청할 수 있습니다.");
        }
        ReferenceClassificationService.Classification classification =
            classifications.classification(id);
        gemini.submit(
            id,
            files.find(id, "references"),
            classification.rawExerciseName(),
            video.title(),
            video.description(),
            video.keyPoints(),
            video.filmingGuide()
        );
    }

    @GetMapping("/admin/reference-classifications/{id}/similar")
    public ExerciseVectorService.SimilarityView similar(
        @PathVariable UUID id, HttpServletRequest request
    ) {
        access.requireAdmin(request, false);
        return vectors.view(id);
    }

    @PostMapping("/admin/reference-classifications/{id}/index")
    public void index(@PathVariable UUID id, HttpServletRequest request) {
        access.requireAdmin(request, true);
        VideoCatalog.ReferenceVideo video = catalog.require(id);
        if (!"READY".equals(video.processingStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "YOLO 검토가 완료된 영상만 검색 자료로 만들 수 있습니다.");
        }
        ReferenceClassificationService.Classification classification =
            classifications.classification(id);
        String description = classification.displayName() == null
            ? classification.rawExerciseName()
            : classification.displayName();
        vectors.ensureIndexedAsync(
            id, files.find(id, "references"), description, video.durationSeconds()
        );
    }

    @GetMapping("/admin/reference-classifications/{id}/video")
    public ResponseEntity<Resource> video(
        @PathVariable UUID id, HttpServletRequest request
    ) {
        access.requireAdmin(request, false);
        Path path = files.find(id, "references");
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(videoMime(path)))
            .header(HttpHeaders.CONTENT_DISPOSITION, "inline")
            .body(new FileSystemResource(path));
    }

    @GetMapping("/experts/me/reference-classification-status")
    public List<ReferenceClassificationService.Classification> mine(HttpServletRequest request) {
        UUID memberId = current.require(request).memberId();
        boolean activeExpert = Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS (
                SELECT 1 FROM expert_qualifications
                WHERE member_id = ? AND status = 'ACTIVE'
            )
            """, Boolean.class, memberId));
        if (!activeExpert) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACTIVE 전문가 자격이 필요합니다.");
        }

        return catalog.all().stream()
            .filter(video -> memberId.equals(video.expertId()))
            .map(video -> classifications.classification(video.referenceId()))
            .toList();
    }

    private static String videoMime(Path path) {
        String name = path.getFileName().toString().toLowerCase();
        if (name.endsWith(".webm")) return "video/webm";
        if (name.endsWith(".mov")) return "video/quicktime";
        return "video/mp4";
    }
}
