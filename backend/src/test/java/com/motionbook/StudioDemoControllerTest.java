package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.web.multipart.MultipartFile;

class StudioDemoControllerTest {
    @Test
    void demoIsResolvedFromMotionNotFromTheLibrary() {
        var videos = new StudioDemoVideos("../motion");
        var available = videos.available();
        assertEquals(1, available.size());
        assertEquals("PUSHUP", available.get(0).exerciseId());
        assertTrue(available.get(0).videoUrl().endsWith("/PUSHUP/video"));
        Path source = videos.require("PUSHUP");
        assertEquals("push_up.mp4", source.getFileName().toString());
        assertTrue(Files.isRegularFile(source));
        assertThrows(ApiException.class, () -> videos.require("SQUAT"));
        assertThrows(ApiException.class, () -> videos.require("../../references"));
    }

    @Test
    void submissionUsesStudioPrecisionWorkflow() throws Exception {
        var videos = mock(StudioDemoVideos.class);
        var workflow = mock(PrecisionWorkflowService.class);
        var controller = new StudioDemoController(videos, workflow);
        var file = mock(MultipartFile.class);
        var expected = new AnalysisWorkflowService.Submission(UUID.randomUUID(), "QUEUED");
        when(workflow.submitStudioDemo("PUSHUP", file)).thenReturn(expected);
        assertEquals(expected, controller.submit("PUSHUP", file));
        verify(workflow).submitStudioDemo("PUSHUP", file);
    }
}
