package com.motionbook;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/** Covers are public metadata; premium source videos remain protected separately. */
@RestController
@RequestMapping("/api")
public class ThumbnailController {
    private final ThumbnailStore storage;
    private final CommerceService commerce;

    public ThumbnailController(ThumbnailStore storage, CommerceService commerce) {
        this.storage = storage;
        this.commerce = commerce;
    }

    private void mutation(HttpServletRequest request) {
        if (!"1".equals(request.getHeader("X-MotionBook-Auth"))
            || "cross-site".equals(request.getHeader("Sec-Fetch-Site")))
            throw new ApiException(HttpStatus.FORBIDDEN, "허용되지 않은 변경 요청입니다.");
    }

    @PostMapping(value="/experts/me/references/{id}/thumbnail",
        consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void videoUpload(@PathVariable UUID id,@RequestParam MultipartFile thumbnail,
        HttpServletRequest request) throws IOException {
        mutation(request);
        commerce.requireVideoOwner(id, request);
        storage.save("videos", id, thumbnail);
    }

    @PostMapping(value="/experts/me/packages/{id}/thumbnail",
        consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void packageUpload(@PathVariable UUID id,@RequestParam MultipartFile thumbnail,
        HttpServletRequest request) throws IOException {
        mutation(request);
        commerce.requireOwnedPackage(id, request);
        storage.save("packages", id, thumbnail);
    }

    @GetMapping("/references/{id}/thumbnail")
    public ResponseEntity<FileSystemResource> videoImage(@PathVariable UUID id,
        HttpServletRequest request) {
        if (!commerce.isPublished(id)) {
            commerce.requireVideoOwner(id, request);
        }
        return image("videos",id);
    }

    @GetMapping("/packages/{id}/thumbnail")
    public ResponseEntity<FileSystemResource> packageImage(@PathVariable UUID id,
        HttpServletRequest request) {
        commerce.publicPackage(id, request);
        return image("packages",id);
    }

    private ResponseEntity<FileSystemResource> image(String kind, UUID id) {
        Path path = storage.find(kind, id);
        if (!Files.isRegularFile(path))
            throw new ApiException(HttpStatus.NOT_FOUND, "등록된 대표 이미지가 없습니다.");
        return ResponseEntity.ok()
            .contentType(MediaType.IMAGE_JPEG)
            .cacheControl(CacheControl.noCache())
            .body(new FileSystemResource(path));
    }
}
