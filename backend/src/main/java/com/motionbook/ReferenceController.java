package com.motionbook;

import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import jakarta.servlet.http.HttpServletRequest;
import com.motionbook.auth.ExpertActivityAccess;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * Expert reference-video registration and file management.
 * YOLO controls video readiness; the administrator assigns the database exercise category separately.
 */
@RestController
@RequestMapping("/api")
public class ReferenceController {
    private final VideoCatalog catalog;
    private final VideoFiles files;
    private final PoseAnalysisService pose;
    private final ReferenceExerciseController exercises;
    private final ReferenceClassificationService classifications;
    private final CommerceService commerce;
    private final ExpertActivityAccess expertActivity;
    private final ThumbnailStore thumbnailStore;
    private final ReferenceRegistrationService registration;

    @Autowired
    public ReferenceController(
        VideoCatalog catalog,
        VideoFiles files,
        PoseAnalysisService pose,
        ReferenceExerciseController exercises,
        ReferenceClassificationService classifications, CommerceService commerce, ExpertActivityAccess expertActivity,
        ThumbnailStore thumbnailStore, ReferenceRegistrationService registration
    ) {
        this.catalog = catalog;
        this.files = files;
        this.pose = pose;
        this.exercises = exercises;
        this.classifications = classifications;
        this.commerce = commerce;
        this.expertActivity = expertActivity;
        this.thumbnailStore = thumbnailStore;
        this.registration = registration;
    }
    ReferenceController(
        VideoCatalog catalog, VideoFiles files, PoseAnalysisService pose,
        ReferenceExerciseController exercises, ReferenceClassificationService classifications,
        CommerceService commerce, ExpertActivityAccess expertActivity, ThumbnailStore thumbnailStore
    ) {
        this(catalog, files, pose, exercises, classifications, commerce, expertActivity,
            thumbnailStore, null);
    }
    ReferenceController(VideoCatalog catalog, VideoFiles files, PoseAnalysisService pose,
        ReferenceExerciseController exercises, ReferenceClassificationService classifications) {
        this(catalog, files, pose, exercises, classifications, null, null, null);
    }
    private void checkMutationHeader(HttpServletRequest request) {
        if (expertActivity != null &&
            (!"1".equals(request.getHeader("X-MotionBook-Auth"))
             || "cross-site".equals(request.getHeader("Sec-Fetch-Site")))) {
            throw new ApiException(HttpStatus.FORBIDDEN, "허용되지 않은 변경 요청입니다.");
        }
    }

    private boolean checkExpert(UUID expertId, HttpServletRequest request) {
        if (expertActivity == null) return false;
        var member = expertActivity.require(request);
        boolean admin = "ADMIN".equals(member.role());
        if (!admin && !member.memberId().equals(expertId))
            throw new ApiException(HttpStatus.FORBIDDEN, "본인 영상만 관리할 수 있습니다.");
        return admin;
    }

    /** Public catalog contains only videos that passed YOLO preparation. */
    @GetMapping("/references")
    public List<VideoCatalog.ReferenceVideo> list(
        @RequestParam(required = false) String exerciseId,
        @RequestParam(required = false) UUID expertId
    ) {
        Set<UUID> packageReferenceIds = commerce == null ? Set.of() : commerce.packageReferenceIds();
        return catalog.all().stream()
            .filter(video -> "READY".equals(video.processingStatus()) && !video.hidden())
            .filter(video -> commerce == null || commerce.isPublished(video.referenceId()))
            .filter(video -> !packageReferenceIds.contains(video.referenceId()))
            .filter(video -> !"PACKAGE_ONLY".equals(video.accessMode()))
            .filter(video -> exerciseId == null
                || exerciseId.equalsIgnoreCase(video.exerciseId()))
            .filter(video -> expertId == null || video.expertId().equals(expertId))
            .toList();
    }

    @GetMapping("/references/{id}")
    public VideoCatalog.ReferenceVideo get(@PathVariable UUID id, HttpServletRequest request) {
        VideoCatalog.ReferenceVideo video = catalog.require(id);
        if (video.hidden() || !"READY".equals(video.processingStatus())
            || (commerce != null && !commerce.canViewReference(id, request))) {
            throw new ApiException(HttpStatus.NOT_FOUND, "현재 공개할 수 없는 영상입니다.");
        }
        return video;
    }

    /** Upload creates an unclassified record; YOLO alone determines READY or FAILED. */
    @PostMapping(
        value = "/experts/me/references",
        consumes = MediaType.MULTIPART_FORM_DATA_VALUE
    )
    @ResponseStatus(HttpStatus.CREATED)
    public VideoCatalog.ReferenceVideo create(
        @RequestParam MultipartFile video,
        @RequestParam UUID expertId,
        @RequestParam(required = false) String exerciseId,
        @RequestParam(required = false) String newExerciseName,
        @RequestParam String title,
        @RequestParam int priceKrw,
        @RequestParam(required = false) String description,
        @RequestParam(required = false) String keyPoints,
        @RequestParam(required = false) String filmingGuide,
        @RequestParam(required = false) String difficulty,
        @RequestParam(required = false) String filmingDirection,
        @RequestParam(defaultValue = "false") boolean packageUpload,
        HttpServletRequest request
    ) throws IOException {
        checkMutationHeader(request);
        checkExpert(expertId, request);
        String rawName = rawExerciseName(exerciseId, newExerciseName);
        String direction = requireDirection(filmingDirection);
        validateFields(title, priceKrw);

        UUID id = UUID.randomUUID();
        VideoFiles.Saved saved = files.save(video, id, "references");
        VideoCatalog.ReferenceVideo entry = new VideoCatalog.ReferenceVideo(
            id, expertId, null, title.trim(), packageUpload ? 0 : priceKrw, "PROCESSING", false,
            saved.originalName(), saved.durationSeconds(), null,
            optional(description, 2000), optional(keyPoints, 1000),
            optional(filmingGuide, 1000), optional(difficulty, 40), direction,
            packageUpload ? "PACKAGE_ONLY" : priceKrw == 0 ? "FREE" : "INDIVIDUAL",
            packageUpload ? "DRAFT" : "PUBLISHED"
        );

        try {
            if (registration != null) {
                registration.register(entry, rawName, packageUpload);
            } else {
                catalog.save(entry);
                classifications.register(id, rawName);
                if (commerce != null && packageUpload) commerce.draftAfterUpload(id);
            }
        } catch (Exception error) {
            if (registration == null) catalog.delete(id);
            try {
                files.delete(id, "references");
            } catch (IOException cleanupFailure) {
                error.addSuppressed(cleanupFailure);
            }
            if (error instanceof IOException io) throw io;
            throw error;
        }

        pose.submit(id, saved.path());
        return commerce == null ? entry : catalog.require(id);
    }

    VideoCatalog.ReferenceVideo create(
        MultipartFile video, UUID expertId, String exerciseId, String newExerciseName,
        String title, int priceKrw, String description, String keyPoints, String filmingGuide,
        String difficulty, String filmingDirection
    ) throws IOException {
        return create(video, expertId, exerciseId, newExerciseName, title, priceKrw,
            description, keyPoints, filmingGuide, difficulty, filmingDirection, false, null);
    }
    /** Expert management shows processing and failed uploads as well as ready videos. */
    @GetMapping("/experts/me/references")
    public List<VideoCatalog.ReferenceVideo> mine(@RequestParam UUID expertId, HttpServletRequest request) {
        boolean admin = checkExpert(expertId, request);
        return catalog.all().stream()
            .filter(video -> admin || video.expertId().equals(expertId))
            .toList();
    }

    public record UpdateRequest(
        String title,
        Integer priceKrw,
        String description,
        String keyPoints,
        String filmingGuide,
        String difficulty,
        String filmingDirection,
        String newExerciseName
    ) {}

    @PatchMapping("/experts/me/references/{id}")
    public VideoCatalog.ReferenceVideo update(
        @PathVariable UUID id,
        @RequestParam UUID expertId,
        @RequestBody UpdateRequest body, HttpServletRequest request
    ) throws IOException {
        checkMutationHeader(request);
        boolean admin = checkExpert(expertId, request);
        VideoCatalog.ReferenceVideo old = requireOwned(id, expertId, admin);
        String title = body.title() == null ? old.title() : body.title().trim();
        int price = body.priceKrw() == null ? old.priceKrw() : body.priceKrw();
        validateFields(title, price);

        String oldRawName = classifications.classification(id).rawExerciseName();
        boolean nameChanged = body.newExerciseName() != null
            && !body.newExerciseName().isBlank()
            && !ReferenceClassificationService.normalize(body.newExerciseName()).equals(oldRawName);
        String direction = body.filmingDirection() == null
            ? old.filmingDirection()
            : requireDirection(body.filmingDirection());
        boolean reanalyze = !Objects.equals(direction, old.filmingDirection());

        if (reanalyze && "PROCESSING".equals(old.processingStatus())) {
            throw new ApiException(
                HttpStatus.CONFLICT,
                "YOLO 검토가 끝난 후 촬영 방향을 수정해 주세요."
            );
        }

        if (commerce != null && price != old.priceKrw()) commerce.requireStandaloneVideo(id);
        Path source = reanalyze ? files.find(id, "references") : null;
        VideoCatalog.ReferenceVideo updated = new VideoCatalog.ReferenceVideo(
            id,
            old.expertId(),
            nameChanged ? null : old.exerciseId(),
            title,
            price,
            reanalyze ? "PROCESSING" : old.processingStatus(),
            old.hidden(),
            old.originalFileName(),
            old.durationSeconds(),
            reanalyze ? null : old.poseError(),
            body.description() == null ? old.description() : optional(body.description(), 2000),
            body.keyPoints() == null ? old.keyPoints() : optional(body.keyPoints(), 1000),
            body.filmingGuide() == null ? old.filmingGuide() : optional(body.filmingGuide(), 1000),
            body.difficulty() == null ? old.difficulty() : optional(body.difficulty(), 40),
            direction, old.accessMode(), old.publicationStatus()
        );

        catalog.save(updated);
        if (commerce != null && price != old.priceKrw()) commerce.setIndividualSale(id, price, request);
        if (nameChanged) {
            classifications.reset(id, body.newExerciseName(), old.expertId());
        }
        if (reanalyze) {
            pose.submit(id, source);
        }
        return updated;
    }

    @DeleteMapping("/experts/me/references/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id, @RequestParam UUID expertId, HttpServletRequest request) throws IOException {
        checkMutationHeader(request);
        boolean admin = checkExpert(expertId, request);
        requireOwned(id, expertId, admin);
        if (commerce != null) commerce.ensureVideoDeletable(id);
        remove(id);
    }

    @GetMapping("/experts/me/references/{id}/video")
    public ResponseEntity<Resource> preview(
        @PathVariable UUID id, @RequestParam UUID expertId, HttpServletRequest request
    ) {
        boolean admin = checkExpert(expertId, request);
        requireOwned(id, expertId, admin);
        return stream(id);
    }

    @GetMapping("/packages/{packageId}/videos/{id}/stream")
    public ResponseEntity<Resource> packageVideo(@PathVariable UUID packageId, @PathVariable UUID id,
                                                 HttpServletRequest request) {
        commerce.requirePackageVideoAccess(packageId, id, request);
        return stream(id);
    }

    @GetMapping("/references/{id}/video")
    public ResponseEntity<Resource> publicVideo(@PathVariable UUID id, HttpServletRequest request) {
        VideoCatalog.ReferenceVideo entry = get(id, request);
        if (commerce != null) commerce.requireVideoAccess(id, request);
        else if (entry.priceKrw() > 0) {
            throw new ApiException(
                HttpStatus.FORBIDDEN,
                "유료 영상의 재생 권한 확인 기능이 아직 연결되지 않았습니다."
            );
        }
        return stream(id);
    }

    VideoCatalog.ReferenceVideo requireReady(UUID id) {
        VideoCatalog.ReferenceVideo video = catalog.require(id);
        if (video.hidden() || !"READY".equals(video.processingStatus())
            || (commerce != null && !commerce.isPublished(id))) {
            throw new ApiException(HttpStatus.NOT_FOUND, "\uc6b4\ub3d9 \uc601\uc0c1\uc744 \ucc3e\uc744 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4.");
        }
        return video;
    }

    private String rawExerciseName(String exerciseId, String newExerciseName) {
        if (newExerciseName != null && !newExerciseName.isBlank()) {
            return ReferenceClassificationService.normalize(newExerciseName);
        }
        if (exerciseId != null && !exerciseId.isBlank()) {
            return exercises.displayName(exercises.requireActive(exerciseId));
        }
        throw new ApiException(HttpStatus.BAD_REQUEST, "운동명을 입력해 주세요.");
    }

    private VideoCatalog.ReferenceVideo requireOwned(UUID id, UUID expertId, boolean admin) {
        VideoCatalog.ReferenceVideo video = catalog.require(id);
        if (!admin && !video.expertId().equals(expertId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "해당 전문가의 영상이 아닙니다.");
        }
        return video;
    }

    private void remove(UUID id) throws IOException {
        catalog.delete(id);
        files.delete(id, "references");
        pose.remove(id);
        if (thumbnailStore != null) thumbnailStore.delete("videos", id);
    }

    private static String requireDirection(String direction) {
        if (direction == null
            || !Set.of("FRONT", "SIDE", "BACK", "DIAGONAL").contains(direction)) {
            throw new ApiException(
                HttpStatus.BAD_REQUEST,
                "촬영 방향은 정면·측면·후면·사선 중에서 선택해 주세요."
            );
        }
        return direction;
    }

    private static String optional(String value, int max) {
        if (value == null || value.isBlank()) return null;
        if (value.length() > max) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "추가 정보의 글자 수 제한을 초과했습니다.");
        }
        return value.trim();
    }

    private static void validateFields(String title, int priceKrw) {
        if (title == null || title.isBlank() || title.length() > 120) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "제목은 1~120자여야 합니다.");
        }
        if (priceKrw < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "가격은 0원 이상이어야 합니다.");
        }
    }

    private ResponseEntity<Resource> stream(UUID id) {
        Path file = files.find(id, "references");
        String name = file.getFileName().toString().toLowerCase();
        String type = name.endsWith(".webm")
            ? "video/webm"
            : name.endsWith(".mov") ? "video/quicktime" : "video/mp4";
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(type))
            .header(HttpHeaders.CONTENT_DISPOSITION, "inline")
            .body(new FileSystemResource(file));
    }
}
