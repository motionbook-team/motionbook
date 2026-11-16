package com.motionbook;

import java.io.IOException;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/** Future technology studio, separate from existing expert comparisons. */
@RestController
@RequestMapping("/api/studio")
public class StudioModelController {
    private final StudioModelWorkflowService workflow;

    public StudioModelController(StudioModelWorkflowService workflow) {
        this.workflow = workflow;
    }

    @GetMapping("/models")
    public List<StudioModelWorkflowService.ModelStatus> models() {
        return workflow.models();
    }

    @PostMapping(value = "/model-analyses", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AnalysisWorkflowService.Submission submit(
        @RequestParam String exerciseId, @RequestParam MultipartFile video
    ) throws IOException {
        return workflow.submit(exerciseId, video);
    }
}
