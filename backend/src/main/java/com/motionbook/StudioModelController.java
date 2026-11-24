package com.motionbook;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/** Future technology studio, separate from existing expert comparisons. */
@RestController
@RequestMapping("/api/studio")
public class StudioModelController {
    private final StudioModelWorkflowService workflow;
    private final AnalysisWorkflowService analyses;

    public StudioModelController(StudioModelWorkflowService workflow, AnalysisWorkflowService analyses) {
        this.workflow = workflow;
        this.analyses = analyses;
    }

    @GetMapping("/models")
    public List<StudioModelWorkflowService.ModelStatus> models() {
        return workflow.models();
    }

    @GetMapping("/model-analyses/{analysisId}/status")
    public AnalysisWorkflowService.AnalysisStatus status(
        @PathVariable UUID analysisId, HttpServletRequest request
    ) {
        if (!StudioResultSession.canRead(request, analysisId)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "분석 요청을 찾을 수 없습니다.");
        }
        return analyses.studioStatus(analysisId);
    }

    @PostMapping(value = "/model-analyses", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AnalysisWorkflowService.Submission submit(
        @RequestParam String exerciseId, @RequestParam MultipartFile video, HttpServletRequest request
    ) throws IOException {
        var submission = workflow.submit(exerciseId, video);
        StudioResultSession.grant(request, submission.analysisId());
        return submission;
    }
}
