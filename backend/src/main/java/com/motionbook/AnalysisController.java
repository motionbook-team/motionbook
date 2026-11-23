package com.motionbook;

import com.motionbook.auth.CurrentMember;
import java.io.IOException;
import java.util.UUID;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/analyses")
public class AnalysisController {
    private final AnalysisWorkflowService workflow;
    private final CommerceService commerce;
    private final CurrentMember current;

    @Autowired
    public AnalysisController(AnalysisWorkflowService workflow, CommerceService commerce, CurrentMember current) {
        this.workflow = workflow;
        this.commerce = commerce;
        this.current = current;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AnalysisWorkflowService.Submission submit(
        @RequestParam UUID referenceId,
        @RequestParam MultipartFile video, HttpServletRequest request
    ) throws IOException {
        UUID memberId = current.require(request).memberId();
        if (commerce != null) commerce.requireVideoAccess(referenceId, request);
        return workflow.submit(referenceId, video, memberId);
    }
    @GetMapping("/{analysisId}/details")
    public java.util.Map<String, Object> details(@PathVariable UUID analysisId) throws IOException {
        return workflow.commonDetails(analysisId);
    }

    @GetMapping("/{analysisId}/status")
    public AnalysisWorkflowService.AnalysisStatus status(
        @PathVariable UUID analysisId, HttpServletRequest request
    ) {
        return workflow.status(analysisId, current.require(request).memberId());
    }
}
