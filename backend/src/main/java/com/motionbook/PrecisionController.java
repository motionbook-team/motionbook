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
@RequestMapping("/api/precision-analyses")
public class PrecisionController {
    private final PrecisionWorkflowService precision;
    private final CommerceService commerce;
    private final CurrentMember current;
    @Autowired
    public PrecisionController(PrecisionWorkflowService precision, CommerceService commerce, CurrentMember current) {
        this.precision = precision;
        this.commerce = commerce;
        this.current = current;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AnalysisWorkflowService.Submission submit(
        @RequestParam UUID referenceId, @RequestParam MultipartFile video,
        HttpServletRequest request
    ) throws IOException {
        UUID memberId = current.require(request).memberId();
        if (commerce != null) commerce.requireVideoAccess(referenceId, request);
        return precision.submit(referenceId, video, memberId);
    }
}
