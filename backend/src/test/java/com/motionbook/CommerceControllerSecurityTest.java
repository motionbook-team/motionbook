package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class CommerceControllerSecurityTest {
    @Test
    void packageCreationRequiresSameOriginMutationHeader() {
        CommerceService commerce = mock(CommerceService.class);
        CommerceController controller = new CommerceController(commerce);
        var request = new MockHttpServletRequest();
        var body = new CommerceService.PackageRequest(
            "Test bundle", "", 1000, List.of(UUID.randomUUID()));
        assertThrows(ApiException.class, () -> controller.create(body, request));
        verifyNoInteractions(commerce);

        request.addHeader("X-MotionBook-Auth", "1");
        request.addHeader("Sec-Fetch-Site", "cross-site");
        assertThrows(ApiException.class, () -> controller.create(body, request));
        verifyNoInteractions(commerce);
    }

    @Test
    void correctlyMarkedRequestReachesAuthenticationLayer() {
        CommerceService commerce = mock(CommerceService.class);
        CommerceController controller = new CommerceController(commerce);
        var request = new MockHttpServletRequest();
        request.addHeader("X-MotionBook-Auth", "1");
        var body = new CommerceService.PackageRequest(
            "Test bundle", "", 1000, List.of(UUID.randomUUID()));
        controller.create(body, request);
        verify(commerce).create(body, request);
    }

    @Test
    void videoVisibilityChangeRequiresAuthenticatedMutationRequest() {
        CommerceService commerce = mock(CommerceService.class);
        CommerceController controller = new CommerceController(commerce);
        UUID video = UUID.randomUUID();
        var body = new CommerceController.PublicationRequest(false);
        var request = new MockHttpServletRequest();
        assertThrows(ApiException.class, () -> controller.publication(video, body, request));
        verifyNoInteractions(commerce);
        request.addHeader("X-MotionBook-Auth", "1");
        controller.publication(video, body, request);
        verify(commerce).setVideoPublication(video, false, request);
    }

    @Test
    void unauthenticatedMutationCannotPublishPackage() {
        CommerceService commerce = mock(CommerceService.class);
        CommerceController controller = new CommerceController(commerce);
        var request = new MockHttpServletRequest();
        assertThrows(ApiException.class,
            () -> controller.publish(UUID.randomUUID(), request));
        verifyNoInteractions(commerce);
    }
}
