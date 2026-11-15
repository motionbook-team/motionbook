package com.motionbook;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.web.multipart.MultipartFile;

class PrecisionControllerTest {
    @Test void delegatesPrecisionSubmission() throws Exception {
        var service = mock(PrecisionWorkflowService.class);
        var controller = new PrecisionController(service);
        UUID reference = UUID.randomUUID();
        UUID analysis = UUID.randomUUID();
        var video = mock(MultipartFile.class);
        var expected = new AnalysisWorkflowService.Submission(analysis, "QUEUED");
        when(service.submit(reference, video)).thenReturn(expected);
        assertEquals(expected, controller.submit(reference, video));
        verify(service).submit(reference, video);
    }
}
