package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

class ReferenceRegistrationServiceTest {
    private final JdbcTemplate db = mock(JdbcTemplate.class);
    private final VideoCatalog catalog = mock(VideoCatalog.class);
    private final ReferenceClassificationService classifications = mock(ReferenceClassificationService.class);
    private final CommerceService commerce = mock(CommerceService.class);
    private final ReferenceRegistrationService registration =
        new ReferenceRegistrationService(db, catalog, classifications, commerce);

    private VideoCatalog.ReferenceVideo video() {
        return new VideoCatalog.ReferenceVideo(
            UUID.randomUUID(), UUID.randomUUID(), null, "Lesson", 1000,
            "PROCESSING", false, "lesson.mp4", 12, null, null, null,
            null, null, "SIDE", "INDIVIDUAL", "PUBLISHED");
    }

    @Test
    void activeQualificationIsLockedBeforeAnythingIsSaved() throws Exception {
        var video = video();
        when(db.query(contains("FOR SHARE"), any(RowMapper.class), eq(video.expertId())))
            .thenReturn(List.of("ACTIVE"));
        registration.register(video, "Push up", false);
        var order = inOrder(db, catalog, classifications);
        order.verify(db).query(contains("FOR SHARE"), any(RowMapper.class), eq(video.expertId()));
        order.verify(catalog).save(video);
        order.verify(classifications).register(video.referenceId(), "Push up");
        verifyNoInteractions(commerce);
    }

    @Test
    void missingOrRevokedQualificationNeverCreatesVideo() {
        var video = video();
        when(db.query(contains("FOR SHARE"), any(RowMapper.class), eq(video.expertId())))
            .thenReturn(List.of(), List.of("REVOKED"));
        assertThrows(ApiException.class, () -> registration.register(video, "Push up", false));
        assertThrows(ApiException.class, () -> registration.register(video, "Push up", false));
        verifyNoInteractions(catalog, classifications, commerce);
    }

    @Test
    void packageDraftIsWrittenOnlyAfterClassification() throws Exception {
        var video = video();
        when(db.query(contains("FOR SHARE"), any(RowMapper.class), eq(video.expertId())))
            .thenReturn(List.of("ACTIVE"));
        registration.register(video, "Push up", true);
        var order = inOrder(db, catalog, classifications, commerce);
        order.verify(db).query(contains("FOR SHARE"), any(RowMapper.class), eq(video.expertId()));
        order.verify(catalog).save(video);
        order.verify(classifications).register(video.referenceId(), "Push up");
        order.verify(commerce).draftAfterUpload(video.referenceId());
    }
}
