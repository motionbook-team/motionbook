package com.motionbook;
import java.io.IOException;
import java.util.UUID;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/precision-analyses")
public class PrecisionController {
    private final PrecisionWorkflowService precision;
    private final CommerceService commerce;
    @Autowired
    public PrecisionController(PrecisionWorkflowService precision, CommerceService commerce) {
        this.precision = precision;
        this.commerce = commerce;
    }
    PrecisionController(PrecisionWorkflowService precision) { this(precision, null); }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AnalysisWorkflowService.Submission submit(
        @RequestParam UUID referenceId, @RequestParam MultipartFile video,
        HttpServletRequest request
    ) throws IOException {
        if (commerce != null) commerce.requireVideoAccess(referenceId, request);
        return precision.submit(referenceId, video);
    }
    AnalysisWorkflowService.Submission submit(UUID referenceId, MultipartFile video) throws IOException {
        return submit(referenceId, video, null);
    }
}
