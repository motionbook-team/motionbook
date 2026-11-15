package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.web.multipart.MultipartFile;

class StudioDemoControllerTest {
    @TempDir
    Path demoDirectory;

    @Test
    void demoIsResolvedFromConfiguredMotionDirectoryNotFromTheLibrary() throws Exception {
        Path demoFile = demoDirectory.resolve("push_up.mp4");
        Files.write(demoFile, new byte[] {0, 1, 2});

        var videos = new StudioDemoVideos(demoDirectory.toString());
        var available = videos.available();

        assertEquals(1, available.size());
        assertEquals("PUSHUP", available.get(0).exerciseId());
        assertTrue(available.get(0).videoUrl().endsWith("/PUSHUP/video"));
        assertEquals(demoFile, videos.require("PUSHUP"));
        assertThrows(ApiException.class, () -> videos.require("SQUAT"));
        assertThrows(ApiException.class, () -> videos.require("../../references"));
    }

    @Test
    void missingDemoFileIsNotListedOrResolved() {
        var videos = new StudioDemoVideos(demoDirectory.toString());

        assertTrue(videos.available().isEmpty());
        assertThrows(ApiException.class, () -> videos.require("PUSHUP"));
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
