package com.motionbook;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReferenceControllerPackageCatalogTest {
    @Test
    void publicCatalogReturnsOnlyStandaloneVideos() {
        UUID expert = UUID.randomUUID();
        UUID standaloneId = UUID.randomUUID();
        UUID packageVideoId = UUID.randomUUID();
        UUID orphanPackageAssetId = UUID.randomUUID();
        var standalone = video(standaloneId, expert, "INDIVIDUAL");
        var packageVideo = video(packageVideoId, expert, "INDIVIDUAL");
        var orphanPackageAsset = video(orphanPackageAssetId, expert, "PACKAGE_ONLY");

        VideoCatalog catalog = mock(VideoCatalog.class);
        CommerceService commerce = mock(CommerceService.class);
        when(catalog.all()).thenReturn(List.of(standalone, packageVideo, orphanPackageAsset));
        when(commerce.packageReferenceIds()).thenReturn(Set.of(packageVideoId));
        when(commerce.isPublished(any(UUID.class))).thenReturn(true);

        var controller = new ReferenceController(
            catalog,
            mock(VideoFiles.class),
            mock(PoseAnalysisService.class),
            mock(ReferenceExerciseController.class),
            mock(ReferenceClassificationService.class),
            commerce,
            null,
            null
        );

        assertEquals(List.of(standalone), controller.list(null, null));
    }

    @Test
    void packageComponentDetailIsHiddenFromVisitorsWithoutEntitlement() {
        UUID referenceId = UUID.randomUUID();
        var packageVideo = video(referenceId, UUID.randomUUID(), "PACKAGE_ONLY");
        VideoCatalog catalog = mock(VideoCatalog.class);
        CommerceService commerce = mock(CommerceService.class);
        when(catalog.require(referenceId)).thenReturn(packageVideo);
        when(commerce.canViewReference(eq(referenceId), any())).thenReturn(false);

        var controller = new ReferenceController(
            catalog,
            mock(VideoFiles.class),
            mock(PoseAnalysisService.class),
            mock(ReferenceExerciseController.class),
            mock(ReferenceClassificationService.class),
            commerce,
            null,
            null
        );

        assertThrows(ApiException.class,
            () -> controller.get(referenceId, new MockHttpServletRequest()));
    }

    private VideoCatalog.ReferenceVideo video(UUID id, UUID expertId, String accessMode) {
        return new VideoCatalog.ReferenceVideo(
            id, expertId, null, "Reference", 0, "READY", false,
            "reference.mp4", 10, null, null, null, null, null, "SIDE",
            accessMode, "PUBLISHED"
        );
    }
}
