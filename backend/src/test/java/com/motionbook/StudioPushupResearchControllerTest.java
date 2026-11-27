package com.motionbook;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.multipart.MultipartFile;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class StudioPushupResearchControllerTest {
    @Test
    void exposesResearchModelStatusWithoutChangingXgboostStatus() {
        var service = mock(StudioPushupResearchService.class);
        var expected = new StudioPushupResearchService.ModelStatus(
            true, "PUSHUP", "YOLO26n + kinematic8",
            "kinematic8-20261121", 109, true, null
        );
        when(service.status()).thenReturn(expected);

        assertEquals(expected, new StudioPushupResearchController(service).status());
        verify(service).status();
    }

    @Test
    void forwardsUploadedVideoToResearchService() {
        var service = mock(StudioPushupResearchService.class);
        var video = mock(MultipartFile.class);
        var expected = Map.<String, Object>of(
            "status", "COMPLETED", "modelName", "YOLO26n + kinematic8"
        );
        when(service.analyze(video)).thenReturn(expected);

        assertEquals(expected, new StudioPushupResearchController(service).analyze(video));
        verify(service).analyze(video);
    }

    @Test
    void exposesDedicatedStatusAndMultipartRoutes() throws Exception {
        assertArrayEquals(
            new String[]{"/status"},
            StudioPushupResearchController.class.getMethod("status")
                .getAnnotation(GetMapping.class).value()
        );
        var analyze = StudioPushupResearchController.class.getMethod(
            "analyze", MultipartFile.class
        ).getAnnotation(PostMapping.class);
        assertArrayEquals(new String[]{"/analyze"}, analyze.value());
        assertEquals(MediaType.MULTIPART_FORM_DATA_VALUE, analyze.consumes()[0]);
    }
}
