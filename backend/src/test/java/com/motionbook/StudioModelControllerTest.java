package com.motionbook;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.multipart.MultipartFile;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class StudioModelControllerTest {
    @Test
    void modelsRemainAnonymous() {
        var workflow = mock(StudioModelWorkflowService.class);
        var controller = new StudioModelController(workflow, mock(AnalysisWorkflowService.class));
        var expected = List.of(new StudioModelWorkflowService.ModelStatus(
            "SQUAT", false, "XGBOOST", null, null, "not ready"
        ));
        when(workflow.models()).thenReturn(expected);
        assertEquals(expected, controller.models());
    }

    @Test
    void submitsWithoutAuthenticationAndGrantsOnlyTheCreatedSession() throws Exception {
        var workflow = mock(StudioModelWorkflowService.class);
        var controller = new StudioModelController(workflow, mock(AnalysisWorkflowService.class));
        var video = mock(MultipartFile.class);
        var expected = new AnalysisWorkflowService.Submission(UUID.randomUUID(), "QUEUED");
        when(workflow.submit("SQUAT", video)).thenReturn(expected);
        var creator = new MockHttpServletRequest();

        assertEquals(expected, controller.submit("SQUAT", video, creator));
        verify(workflow).submit("SQUAT", video);
        assertTrue(StudioResultSession.canRead(creator, expected.analysisId()));
        assertFalse(StudioResultSession.canRead(new MockHttpServletRequest(), expected.analysisId()));
    }

    @Test
    void statusIsAvailableOnlyToTheSessionThatSubmittedTheStudioJob() {
        var analysis = mock(AnalysisWorkflowService.class);
        var controller = new StudioModelController(mock(StudioModelWorkflowService.class), analysis);
        UUID id = UUID.randomUUID();
        var expected = new AnalysisWorkflowService.AnalysisStatus(
            id, "QUEUED", null, null, null, null, null, null
        );
        var creator = new MockHttpServletRequest();
        StudioResultSession.grant(creator, id);
        when(analysis.studioStatus(id)).thenReturn(expected);

        assertEquals(expected, controller.status(id, creator));
        assertEquals(HttpStatus.NOT_FOUND,
            assertThrows(ApiException.class, () -> controller.status(id, new MockHttpServletRequest())).status);

        var otherSession = new MockHttpServletRequest();
        otherSession.getSession(true);
        assertEquals(HttpStatus.NOT_FOUND,
            assertThrows(ApiException.class, () -> controller.status(id, otherSession)).status);
        verify(analysis, times(1)).studioStatus(id);
    }

    @Test
    void statusAccessEndsWhenTheCreatorSessionIsInvalidated() {
        var analysis = mock(AnalysisWorkflowService.class);
        var controller = new StudioModelController(mock(StudioModelWorkflowService.class), analysis);
        UUID id = UUID.randomUUID();
        var creator = new MockHttpServletRequest();
        StudioResultSession.grant(creator, id);
        creator.getSession(false).invalidate();

        assertEquals(HttpStatus.NOT_FOUND,
            assertThrows(ApiException.class, () -> controller.status(id, creator)).status);
        verifyNoInteractions(analysis);
    }

    @Test
    void exposesDedicatedStudioStatusRouteWithSessionRequest() throws Exception {
        assertArrayEquals(
            new String[]{"/model-analyses/{analysisId}/status"},
            StudioModelController.class.getMethod("status", UUID.class, HttpServletRequest.class)
                .getAnnotation(GetMapping.class).value()
        );
        assertArrayEquals(
            new String[]{"/model-analyses"},
            StudioModelController.class.getMethod(
                "submit", String.class, MultipartFile.class, HttpServletRequest.class
            ).getAnnotation(PostMapping.class).value()
        );
        assertEquals(3, StudioModelController.class.getDeclaredMethods().length);
    }
}
