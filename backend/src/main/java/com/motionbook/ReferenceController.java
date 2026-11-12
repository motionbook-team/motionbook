package com.motionbook;

import java.io.IOException;
import java.nio.file.Path;
import java.util.*;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/**
 * 차지환 담당: 전문가 기준 영상 API 전체와 운영자 영상 관리.
 *
 * 책임 구분:
 * - 전문가 프로필/로그인은 유제훈 담당입니다.
 * - 여기서는 기준 영상 등록·수정·삭제 및 영상 파일만 관리합니다.
 * - AI 기준 동작의 관절 추출은 종목별 담당자가 작업하므로 준비 완료를 가짜로 표시하지 않습니다.
 *
 * ⚠ 인증 연결 전 로컬 개발 전용입니다.
 * 전문가 ID는 임시 전달값이며 나중에 로그인 계정에서 가져오도록 교체해야 합니다.
 */
@RestController
@RequestMapping("/api")
public class ReferenceController {
    private final VideoCatalog catalog;
    private final VideoFiles files;
    private final PoseAnalysisService pose;

    public ReferenceController(VideoCatalog catalog, VideoFiles files, PoseAnalysisService pose) {
        this.catalog = catalog;
        this.files = files;
        this.pose = pose;
    }

    /** 사용자에게는 AI 준비가 완료되고 숨김 처리되지 않은 영상만 보입니다. */
    @GetMapping("/references")
    public List<VideoCatalog.ReferenceVideo> list(
        @RequestParam(required = false) String exerciseId,
        @RequestParam(required = false) UUID expertId
    ) {
        return catalog.all().stream()
            .filter(v -> v.processingStatus().equals("READY") && !v.hidden())
            .filter(v -> exerciseId == null || exerciseId.equalsIgnoreCase(v.exerciseId()))
            .filter(v -> expertId == null || v.expertId().equals(expertId))
            .toList();
    }

    @GetMapping("/references/{id}")
    public VideoCatalog.ReferenceVideo get(@PathVariable UUID id) {
        VideoCatalog.ReferenceVideo video = catalog.require(id);
        if (!video.processingStatus().equals("READY") || video.hidden())
            throw new ApiException(HttpStatus.NOT_FOUND, "현재 공개되지 않은 영상입니다.");
        return video;
    }

    /** 등록 후 PROCESSING으로 남겨 두고 실제 AI 준비가 완료됐을 때만 공개합니다. */
    @PostMapping(value = "/experts/me/references", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public VideoCatalog.ReferenceVideo create(
        @RequestParam MultipartFile video,
        @RequestParam UUID expertId,
        @RequestParam(required = false) String exerciseId,
        @RequestParam String title,
        @RequestParam int priceKrw,
        @RequestParam(required = false) String description,
        @RequestParam(required = false) String keyPoints,
        @RequestParam(required = false) String filmingGuide,
        @RequestParam(required = false) String difficulty,
        @RequestParam(required = false) String filmingDirection
    ) throws IOException {
        String exercise = (exerciseId == null || exerciseId.isBlank()) ? null : ExerciseController.requireExercise(exerciseId);
        validateFields(title, priceKrw);
        UUID id = UUID.randomUUID();
        VideoFiles.Saved saved = files.save(video, id, "references");
        VideoCatalog.ReferenceVideo entry = new VideoCatalog.ReferenceVideo(
            id, expertId, exercise, title.trim(), priceKrw, "PROCESSING", false,
            saved.originalName(), saved.durationSeconds(), null,
            optional(description, 2000), optional(keyPoints, 1000),
            optional(filmingGuide, 1000), optional(difficulty, 40), optional(filmingDirection, 40)
        );
        try {
            catalog.save(entry);
        } catch (IOException ex) {
            files.delete(id, "references");
            throw ex;
        }
        pose.submit(id, saved.path());
        return entry;
    }

    /** 전문가 본인 관리 화면에서는 처리 중인 영상도 목록에 표시합니다. */
    @GetMapping("/experts/me/references")
    public List<VideoCatalog.ReferenceVideo> mine(@RequestParam UUID expertId) {
        return catalog.all().stream().filter(v -> v.expertId().equals(expertId)).toList();
    }

    public record UpdateRequest(String title, Integer priceKrw, String description,
                                String keyPoints, String filmingGuide, String difficulty,
                                String filmingDirection) {}

    @PatchMapping("/experts/me/references/{id}")
    public VideoCatalog.ReferenceVideo update(
        @PathVariable UUID id,
        @RequestParam UUID expertId,
        @RequestBody UpdateRequest body
    ) throws IOException {
        VideoCatalog.ReferenceVideo old = requireOwned(id, expertId);
        String title = body.title() == null ? old.title() : body.title().trim();
        int price = body.priceKrw() == null ? old.priceKrw() : body.priceKrw();
        validateFields(title, price);
        VideoCatalog.ReferenceVideo updated = new VideoCatalog.ReferenceVideo(
            id, old.expertId(), old.exerciseId(), title, price,
            old.processingStatus(), old.hidden(), old.originalFileName(), old.durationSeconds(), old.poseError(),
            body.description() == null ? old.description() : optional(body.description(), 2000),
            body.keyPoints() == null ? old.keyPoints() : optional(body.keyPoints(), 1000),
            body.filmingGuide() == null ? old.filmingGuide() : optional(body.filmingGuide(), 1000),
            body.difficulty() == null ? old.difficulty() : optional(body.difficulty(), 40),
            body.filmingDirection() == null ? old.filmingDirection() : optional(body.filmingDirection(), 40)
        );
        catalog.save(updated);
        return updated;
    }

    @DeleteMapping("/experts/me/references/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id, @RequestParam UUID expertId) throws IOException {
        requireOwned(id, expertId);
        remove(id);
    }

    /** 개발 중 영상이 맞는지 전문가 관리 화면에서 직접 확인하는 재생 API입니다. */
    @GetMapping("/experts/me/references/{id}/video")
    public ResponseEntity<Resource> preview(@PathVariable UUID id, @RequestParam UUID expertId) {
        requireOwned(id, expertId);
        return stream(id);
    }

    @GetMapping("/references/{id}/video")
    public ResponseEntity<Resource> publicVideo(@PathVariable UUID id) {
        VideoCatalog.ReferenceVideo entry = get(id);
        if (entry.priceKrw() > 0)
            throw new ApiException(HttpStatus.FORBIDDEN, "유료 영상의 재생 권한 확인 기능이 아직 연결되지 않았습니다.");
        return stream(id);
    }

    /** 운영자는 숨긴 영상과 아직 준비 중인 영상도 관리 목록에서 볼 수 있습니다. */
    @GetMapping("/admin/references")
    public List<VideoCatalog.ReferenceVideo> adminList() {
        return catalog.all();
    }

    public record AdminUpdate(Boolean hidden) {}

    /** 신고 등으로 영상 공개를 중단할 때는 파일을 지우지 않고 숨김 처리합니다. */
    @PatchMapping("/admin/references/{id}")
    public VideoCatalog.ReferenceVideo hide(
        @PathVariable UUID id, @RequestBody AdminUpdate body
    ) throws IOException {
        VideoCatalog.ReferenceVideo old = catalog.require(id);
        if (body.hidden() == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "숨김 여부를 지정해 주세요.");
        }
        VideoCatalog.ReferenceVideo changed = new VideoCatalog.ReferenceVideo(
            old.referenceId(), old.expertId(), old.exerciseId(), old.title(), old.priceKrw(),
            old.processingStatus(), body.hidden(), old.originalFileName(), old.durationSeconds(), old.poseError(),
            old.description(), old.keyPoints(), old.filmingGuide(), old.difficulty(), old.filmingDirection()
        );
        catalog.save(changed);
        return changed;
    }

    @DeleteMapping("/admin/references/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void adminDelete(@PathVariable UUID id) throws IOException {
        catalog.require(id);
        remove(id);
    }

    /** 분석 접수 시 공개 여부 검사에 사용합니다. */
    VideoCatalog.ReferenceVideo requireReady(UUID id) {
        return get(id);
    }

    private VideoCatalog.ReferenceVideo requireOwned(UUID id, UUID expertId) {
        VideoCatalog.ReferenceVideo item = catalog.require(id);
        if (!item.expertId().equals(expertId))
            throw new ApiException(HttpStatus.FORBIDDEN, "해당 전문가의 영상이 아닙니다.");
        return item;
    }

    private void remove(UUID id) throws IOException {
        catalog.delete(id);
        files.delete(id, "references");
        pose.remove(id);
    }

    private static String optional(String value, int max) {
        if (value == null || value.isBlank()) return null;
        if (value.length() > max)
            throw new ApiException(HttpStatus.BAD_REQUEST, "추가 정보의 글자 수 제한을 초과했습니다.");
        return value.trim();
    }

    private static void validateFields(String title, int priceKrw) {
        if (title == null || title.isBlank() || title.length() > 120)
            throw new ApiException(HttpStatus.BAD_REQUEST, "제목은 1~120자여야 합니다.");
        if (priceKrw < 0)
            throw new ApiException(HttpStatus.BAD_REQUEST, "가격은 0원 이상이어야 합니다.");
    }

    private ResponseEntity<Resource> stream(UUID id) {
        Path file = files.find(id, "references");
        String type = file.toString().endsWith(".webm") ? "video/webm" :
            file.toString().endsWith(".mov") ? "video/quicktime" : "video/mp4";
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(type))
            .header(HttpHeaders.CONTENT_DISPOSITION, "inline")
            .body(new FileSystemResource(file));
    }
}
