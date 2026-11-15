package com.motionbook;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class AnalysisResultControllerTest {
    @Test void completedJobReturnsSavedResult() {
        var workflow = mock(AnalysisWorkflowService.class);
        var reader = mock(AnalysisResultReader.class);
        var controller = new AnalysisResultController(workflow, reader);
        UUID id = UUID.randomUUID();
        when(workflow.status(id)).thenReturn(new AnalysisWorkflowService.AnalysisStatus(
            id, "COMPLETED", null, null, null, null, null, null));
        when(reader.find(id)).thenReturn(Map.of("score", 92.0));
        assertEquals(92.0, controller.result(id).get("score"));
        verify(reader).find(id);
    }
    @Test void incompleteJobCannotReadResult() {
        var workflow = mock(AnalysisWorkflowService.class);
        var reader = mock(AnalysisResultReader.class);
        var controller = new AnalysisResultController(workflow, reader);
        UUID id = UUID.randomUUID();
        when(workflow.status(id)).thenReturn(new AnalysisWorkflowService.AnalysisStatus(
            id, "FAILED", "AI_ERROR", null, null, null, null, null));
        assertThrows(ApiException.class, () -> controller.result(id));
        verifyNoInteractions(reader);
    }
}
