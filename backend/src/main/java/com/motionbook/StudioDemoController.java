package com.motionbook;

import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/** Studio-only video inventory and precision submissions, separate from Library. */
@RestController
@RequestMapping("/api/studio")
public class StudioDemoController {
    private final StudioDemoVideos videos;
    private final PrecisionWorkflowService precision;

    public StudioDemoController(StudioDemoVideos videos, PrecisionWorkflowService precision) {
        this.videos = videos;
        this.precision = precision;
    }

    @GetMapping("/demo-references")
    public List<StudioDemoVideos.DemoReference> list() {
        return videos.available();
    }

    @GetMapping("/demo-references/{exerciseId}/video")
    public ResponseEntity<Resource> video(@PathVariable String exerciseId) {
        Path path = videos.require(exerciseId);
        return ResponseEntity.ok()
            .contentType(MediaType.valueOf("video/mp4"))
            .header(HttpHeaders.CONTENT_DISPOSITION, "inline")
            .body(new FileSystemResource(path));
    }

    @PostMapping(value = "/precision-analyses", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AnalysisWorkflowService.Submission submit(
        @RequestParam String exerciseId, @RequestParam MultipartFile video
    ) throws IOException {
        return precision.submitStudioDemo(exerciseId, video);
    }
}
