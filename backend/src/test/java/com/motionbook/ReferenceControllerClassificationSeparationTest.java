package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

class ReferenceControllerClassificationSeparationTest {
    private final VideoCatalog catalog = mock(VideoCatalog.class);
    private final VideoFiles files = mock(VideoFiles.class);
    private final PoseAnalysisService pose = mock(PoseAnalysisService.class);
    private final ReferenceExerciseController exercises = mock(ReferenceExerciseController.class);
    private final ReferenceClassificationService classifications =
        mock(ReferenceClassificationService.class);
    private ReferenceController controller;

    @BeforeEach
    void setup() {
        controller = new ReferenceController(catalog, files, pose, exercises, classifications);
    }

    @Test
    void uploadStoresRawNameAndQueuesOnlyYolo() throws Exception {
        MockMultipartFile upload = sampleUpload();
        Path path = Path.of("sample.mp4");
        when(files.save(eq(upload), any(UUID.class), eq("references")))
            .thenReturn(new VideoFiles.Saved(path, "sample.mp4", 19.0));

        VideoCatalog.ReferenceVideo saved = controller.create(
            upload, UUID.randomUUID(), null, "바벨 백스쿼트", "스쿼트 강의", 0,
            "설명", "무릎 주의", "측면 고정", "초급", "SIDE"
        );

        assertEquals("PROCESSING", saved.processingStatus());
        assertEquals("PUBLISHED", saved.publicationStatus(), "Standalone uploads are public once READY");
        assertNull(saved.exerciseId());
        verify(catalog).save(saved);
        verify(classifications).register(saved.referenceId(), "바벨 백스쿼트");
        verify(pose).submit(saved.referenceId(), path);
        verifyNoMoreInteractions(pose, classifications);
    }

    @Test
    void packageUploadRemainsDraftUntilPackagePublication() throws Exception {
        MockMultipartFile upload = sampleUpload();
        Path path = Path.of("package.mp4");
        when(files.save(eq(upload), any(UUID.class), eq("references")))
            .thenReturn(new VideoFiles.Saved(path, "package.mp4", 10.0));
        VideoCatalog.ReferenceVideo saved = controller.create(
            upload, UUID.randomUUID(), null, "스쿼트", "패키지 강의", 4900,
            null, null, null, null, "SIDE", true, null
        );
        assertEquals("DRAFT", saved.publicationStatus());
        assertEquals("PACKAGE_ONLY", saved.accessMode());
        assertEquals(0, saved.priceKrw());
        verify(pose).submit(saved.referenceId(), path);
    }

    @Test
    void existingExerciseSelectionIsStoredAsRawNameNotAsDatabaseCategory() throws Exception {
        MockMultipartFile upload = sampleUpload();
        Path path = Path.of("sample.mp4");
        when(files.save(eq(upload), any(UUID.class), eq("references")))
            .thenReturn(new VideoFiles.Saved(path, "sample.mp4", 10.0));
        when(exercises.requireActive("SQUAT")).thenReturn("SQUAT");
        when(exercises.displayName("SQUAT")).thenReturn("스쿼트");

        VideoCatalog.ReferenceVideo saved = controller.create(
            upload, UUID.randomUUID(), "SQUAT", null, "스쿼트 강의", 0,
            null, null, null, null, "DIAGONAL"
        );

        assertNull(saved.exerciseId());
        verify(classifications).register(saved.referenceId(), "스쿼트");
        verify(pose).submit(saved.referenceId(), path);
    }

    @Test
    void publicCatalogDependsOnYoloReadinessNotAdminClassification() {
        UUID expert = UUID.randomUUID();
        var ready = video(UUID.randomUUID(), expert, "READY", false);
        var processing = video(UUID.randomUUID(), expert, "PROCESSING", false);
        var failed = video(UUID.randomUUID(), expert, "FAILED", false);
        var hidden = video(UUID.randomUUID(), expert, "READY", true);
        when(catalog.all()).thenReturn(List.of(ready, processing, failed, hidden));

        assertEquals(List.of(ready), controller.list(null, null));
        verifyNoInteractions(classifications);
    }

    @Test
    void readyVideoCanBeOpenedBeforeAdminAssignsDatabaseCategory() {
        UUID id = UUID.randomUUID();
        var ready = video(id, UUID.randomUUID(), "READY", false);
        when(catalog.require(id)).thenReturn(ready);

        assertSame(ready, controller.get(id, null));
        verifyNoInteractions(classifications);
    }

    @Test
    void publicDetailRejectsVideosThatDidNotPassYolo() {
        UUID id = UUID.randomUUID();
        when(catalog.require(id)).thenReturn(
            video(id, UUID.randomUUID(), "PROCESSING", false)
        );

        assertThrows(ApiException.class, () -> controller.get(id, null));
        verifyNoInteractions(classifications);
    }

    private VideoCatalog.ReferenceVideo video(
        UUID id, UUID expert, String status, boolean hidden
    ) {
        return new VideoCatalog.ReferenceVideo(
            id, expert, null, "테스트 영상", 0, status, hidden,
            "video.mp4", 12, null, null, null, null, null, "SIDE"
        );
    }

    private MockMultipartFile sampleUpload() {
        return new MockMultipartFile("video", "sample.mp4", "video/mp4", new byte[]{0, 1, 2});
    }
}
