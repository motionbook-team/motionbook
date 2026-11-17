package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.multipart.MultipartFile;

class StudioModelControllerTest {
    @Test
    void listsOnlyModelRegistryEntriesFromTheModelWorkflow() {
        var workflow = mock(StudioModelWorkflowService.class);
        var controller = new StudioModelController(workflow);
        var expected = List.of(
            new StudioModelWorkflowService.ModelStatus(
                "SQUAT", false, "XGBOOST", null, null, "Model not trained yet.")
        );
        when(workflow.models()).thenReturn(expected);
        assertEquals(expected, controller.models());
        verify(workflow).models();
    }

    @Test
    void acceptsReferenceFreeXgboostAnalysis() throws Exception {
        var workflow = mock(StudioModelWorkflowService.class);
        var controller = new StudioModelController(workflow);
        var video = mock(MultipartFile.class);
        var expected = new AnalysisWorkflowService.Submission(UUID.randomUUID(), "QUEUED");
        when(workflow.submit("SQUAT", video)).thenReturn(expected);

        assertEquals(expected, controller.submit("SQUAT", video));
        verify(workflow).submit("SQUAT", video);
    }

    @Test
    void controllerOffersOnlyModelRoutes() throws Exception {
        assertArrayEquals(new String[] {"/models"},
            StudioModelController.class.getMethod("models")
                .getAnnotation(GetMapping.class).value());
        assertArrayEquals(new String[] {"/model-analyses"},
            StudioModelController.class
                .getMethod("submit", String.class, MultipartFile.class)
                .getAnnotation(PostMapping.class).value());
        assertEquals(2, StudioModelController.class.getDeclaredMethods().length);
    }
}
