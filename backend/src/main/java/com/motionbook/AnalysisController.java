package com.motionbook;

import java.io.IOException;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/analyses")
public class AnalysisController {
    private final AnalysisWorkflowService workflow;

    public AnalysisController(AnalysisWorkflowService workflow) {
        this.workflow = workflow;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AnalysisWorkflowService.Submission submit(
        @RequestParam UUID referenceId,
        @RequestParam MultipartFile video
    ) throws IOException {
        return workflow.submit(referenceId, video);
    }

    @GetMapping("/{analysisId}/details")
    public java.util.Map<String, Object> details(@PathVariable UUID analysisId) throws IOException {
        return workflow.commonDetails(analysisId);
    }

    @GetMapping("/{analysisId}/status")
    public AnalysisWorkflowService.AnalysisStatus status(@PathVariable UUID analysisId) {
        return workflow.status(analysisId);
    }
}
