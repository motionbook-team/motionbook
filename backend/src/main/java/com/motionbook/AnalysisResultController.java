package com.motionbook;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/analyses")
public class AnalysisResultController {
    private final AnalysisWorkflowService workflow;
    private final AnalysisResultReader reader;
    public AnalysisResultController(AnalysisWorkflowService workflow, AnalysisResultReader reader) {
        this.workflow = workflow;
        this.reader = reader;
    }
    @GetMapping("/{analysisId}/result")
    public Map<String, Object> result(@PathVariable UUID analysisId) {
        if (!"COMPLETED".equals(workflow.status(analysisId).status())) {
            throw new ApiException(HttpStatus.CONFLICT, "Analysis is not completed.");
        }
        return reader.find(analysisId);
    }
}
