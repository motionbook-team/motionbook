package com.motionbook;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.web.multipart.MultipartFile;

class AnalysisControllerTest {
    @Test
    void submitsAnalysisAndReturnsReceipt() throws Exception {
        AnalysisWorkflowService workflow = mock(AnalysisWorkflowService.class);
        AnalysisController controller = new AnalysisController(workflow);
        UUID referenceId = UUID.randomUUID();
        UUID analysisId = UUID.randomUUID();
        MultipartFile video = mock(MultipartFile.class);
        var expected = new AnalysisWorkflowService.Submission(analysisId, "QUEUED");
        when(workflow.submit(referenceId, video)).thenReturn(expected);

        assertEquals(expected, controller.submit(referenceId, video));
        verify(workflow).submit(referenceId, video);
    }

    @Test
    void delegatesStatusLookup() {
        AnalysisWorkflowService workflow = mock(AnalysisWorkflowService.class);
        AnalysisController controller = new AnalysisController(workflow);
        UUID analysisId = UUID.randomUUID();
        var expected = new AnalysisWorkflowService.AnalysisStatus(
            analysisId, "FAILED", "AI_UNAVAILABLE", "AI unavailable",
            null, null, null, null
        );
        when(workflow.status(analysisId)).thenReturn(expected);

        assertEquals(expected, controller.status(analysisId));
        verify(workflow).status(analysisId);
    }
}
