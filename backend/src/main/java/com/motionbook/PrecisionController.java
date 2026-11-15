package com.motionbook;
import java.io.IOException;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/precision-analyses")
public class PrecisionController {
    private final PrecisionWorkflowService precision;
    public PrecisionController(PrecisionWorkflowService precision) { this.precision = precision; }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AnalysisWorkflowService.Submission submit(
        @RequestParam UUID referenceId, @RequestParam MultipartFile video
    ) throws IOException {
        return precision.submit(referenceId, video);
    }
}
