package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.MemberAuthErrorHandler;
import com.motionbook.auth.MemberAuthService;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ReferenceClassificationMineAccessTest {
    private static final String PATH = "/api/experts/me/reference-classification-status";
    private final UUID userId = UUID.randomUUID();
    private final UUID expertRoleId = UUID.randomUUID();
    private final UUID adminId = UUID.randomUUID();
    private final UUID otherId = UUID.randomUUID();
    private final UUID ownReadyId = UUID.randomUUID();
    private final UUID ownProcessingId = UUID.randomUUID();
    private final UUID foreignHiddenId = UUID.randomUUID();
    private final UUID foreignDraftId = UUID.randomUUID();
    private final UUID foreignProcessingId = UUID.randomUUID();

    private JdbcTemplate db;
    private VideoCatalog catalog;
    private ReferenceClassificationService classifications;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        db = new JdbcTemplate(new DriverManagerDataSource(
            "jdbc:h2:mem:classification_access_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1",
            "sa", ""
        ));
        db.execute("CREATE TABLE members (member_id UUID PRIMARY KEY, qualification_status VARCHAR(16))");
        for (UUID id : new UUID[] {userId, expertRoleId, adminId, otherId}) {
            db.update("INSERT INTO members(member_id) VALUES (?)", id);
        }

        MemberAuthService auth = mock(MemberAuthService.class);
        when(auth.current(userId)).thenReturn(new MemberAuthService.MemberView(userId, "user@example.com", "USER"));
        when(auth.current(expertRoleId)).thenReturn(
            new MemberAuthService.MemberView(expertRoleId, "expert@example.com", "EXPERT")
        );
        when(auth.current(adminId)).thenReturn(
            new MemberAuthService.MemberView(adminId, "admin@example.com", "ADMIN")
        );

        catalog = mock(VideoCatalog.class);
        classifications = mock(ReferenceClassificationService.class);
        var ownReady = video(ownReadyId, userId, "READY", false, "PUBLISHED");
        var ownProcessing = video(ownProcessingId, userId, "PROCESSING", true, "DRAFT");
        var foreignHidden = video(foreignHiddenId, otherId, "READY", true, "DRAFT");
        var foreignDraft = video(foreignDraftId, otherId, "READY", false, "DRAFT");
        var foreignProcessing = video(foreignProcessingId, otherId, "PROCESSING", false, "PUBLISHED");
        when(catalog.all()).thenReturn(List.of(
            ownReady, foreignHidden, foreignDraft, ownProcessing, foreignProcessing
        ));
        when(classifications.classificationOrPending(ownReady)).thenReturn(classification(ownReadyId, "CLASSIFIED"));
        when(classifications.classificationOrPending(ownProcessing)).thenReturn(classification(ownProcessingId, "PENDING"));

        var controller = new ReferenceClassificationController(
            classifications,
            mock(AdminReviewAccess.class),
            mock(GeminiExerciseClassifier.class),
            mock(ExerciseVectorService.class),
            catalog,
            mock(VideoFiles.class),
            mock(PoseAnalysisService.class),
            new CurrentMember(auth),
            db
        );
        mvc = MockMvcBuilders.standaloneSetup(controller)
            .setControllerAdvice(new ApiErrorHandler(), new MemberAuthErrorHandler())
            .build();
    }

    @Test
    void anonymousRequestIsRejected() throws Exception {
        mvc.perform(get(PATH))
            .andExpect(status().isUnauthorized());
        verifyNoInteractions(catalog, classifications);
    }

    @Test
    void inactiveUserExpertAndAdminRolesAreAllRejected() throws Exception {
        db.update("UPDATE members SET qualification_status='REVOKED' WHERE member_id=?", expertRoleId);
        mvc.perform(get(PATH).session(session(userId)))
            .andExpect(status().isForbidden());
        mvc.perform(get(PATH).session(session(expertRoleId)))
            .andExpect(status().isForbidden());
        mvc.perform(get(PATH).session(session(adminId)))
            .andExpect(status().isForbidden());
        verifyNoInteractions(catalog, classifications);
    }

    @Test
    void activeUserReceivesOnlyTheirOwnClassificationStatusesAndForgedExpertIdIsIgnored() throws Exception {
        activate(userId);

        mvc.perform(get(PATH)
                .param("expertId", otherId.toString())
                .session(session(userId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].referenceId").value(ownReadyId.toString()))
            .andExpect(jsonPath("$[0].classificationStatus").value("CLASSIFIED"))
            .andExpect(jsonPath("$[1].referenceId").value(ownProcessingId.toString()))
            .andExpect(jsonPath("$[1].classificationStatus").value("PENDING"));

        verify(classifications).classificationOrPending(argThat(video -> video.referenceId().equals(ownReadyId)));
        verify(classifications).classificationOrPending(argThat(video -> video.referenceId().equals(ownProcessingId)));
        verify(classifications, never()).classificationOrPending(argThat(video -> video.referenceId().equals(foreignHiddenId)));
        verify(classifications, never()).classificationOrPending(argThat(video -> video.referenceId().equals(foreignDraftId)));
        verify(classifications, never()).classificationOrPending(argThat(video -> video.referenceId().equals(foreignProcessingId)));
    }

    @Test
    void activeQualificationAllowsMembersRegardlessOfTheirAccountRole() throws Exception {
        activate(expertRoleId);
        activate(adminId);

        mvc.perform(get(PATH).session(session(expertRoleId)))
            .andExpect(status().isOk());
        mvc.perform(get(PATH).session(session(adminId)))
            .andExpect(status().isOk());
    }

    private void activate(UUID memberId) {
        db.update("UPDATE members SET qualification_status='ACTIVE' WHERE member_id=?", memberId);
    }

    private MockHttpSession session(UUID memberId) {
        var session = new MockHttpSession();
        session.setAttribute(CurrentMember.SESSION_MEMBER_ID, memberId);
        session.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 0L);
        return session;
    }

    private VideoCatalog.ReferenceVideo video(
        UUID id, UUID owner, String processingStatus, boolean hidden, String publicationStatus
    ) {
        return new VideoCatalog.ReferenceVideo(
            id, owner, null, "Reference " + id, 0, processingStatus, hidden,
            "reference.mp4", 10.0, null, null, null, null, null, "SIDE", "FREE", publicationStatus
        );
    }

    private ReferenceClassificationService.Classification classification(UUID id, String status) {
        return new ReferenceClassificationService.Classification(
            id, "Push up", null, null, status, null, null, 0,
            "NOT_STARTED", null, null, null, null, null, null, null, null, null
        );
    }
}
