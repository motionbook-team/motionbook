package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.MemberAuthService;
import com.motionbook.auth.MemberAuthErrorHandler;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class UploadVideoOwnershipTest {
    @TempDir Path root;
    private JdbcTemplate db;
    private MockMvc mvc;
    private final UUID owner = UUID.randomUUID();
    private final UUID other = UUID.randomUUID();
    private final UUID common = UUID.randomUUID();
    private final UUID precision = UUID.randomUUID();
    private final UUID studio = UUID.randomUUID();
    private final UUID orphan = UUID.randomUUID();

    @BeforeEach
    void setup() throws Exception {
        db = new JdbcTemplate(new DriverManagerDataSource(
            "jdbc:h2:mem:upload_" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1", "sa", ""));
        db.execute("CREATE TABLE user_video_uploads(upload_id UUID PRIMARY KEY, exercise_id VARCHAR(16))");
        db.execute("CREATE TABLE analysis_jobs(upload_id UUID, user_id UUID, analysis_mode VARCHAR(30))");
        seed(common, owner, "COMMON_COMPARISON", "common");
        seed(precision, owner, "PRECISION", "precision");
        seed(studio, null, "MODEL_INFERENCE", "studio-model");
        db.update("INSERT INTO user_video_uploads VALUES (?, 'PUSHUP')", orphan);
        Files.createDirectories(root.resolve("submissions/PUSHUP"));
        Files.write(root.resolve("submissions/PUSHUP/" + orphan + ".mp4"), new byte[]{1,2,3,4});
        var auth = mock(MemberAuthService.class);
        when(auth.current(owner)).thenReturn(new MemberAuthService.MemberView(owner, "owner@example.com", "USER"));
        when(auth.current(other)).thenReturn(new MemberAuthService.MemberView(other, "other@example.com", "ADMIN"));
        mvc = MockMvcBuilders.standaloneSetup(new UploadController(new VideoFiles(root.toString()), db, new CurrentMember(auth)))
            .addFilters(new LegacyUploadRetirementFilter())
            .setControllerAdvice(new ApiErrorHandler(), new MemberAuthErrorHandler()).build();
    }

    private void seed(UUID id, UUID member, String mode, String folder) throws Exception {
        db.update("INSERT INTO user_video_uploads VALUES (?, 'PUSHUP')", id);
        db.update("INSERT INTO analysis_jobs VALUES (?, ?, ?)", id, member, mode);
        Path dir = Files.createDirectories(root.resolve("submissions/" + folder));
        Files.write(dir.resolve(id + ".mp4"), new byte[]{1,2,3,4});
    }

    private MockHttpSession session(UUID member) {
        var session = new MockHttpSession();
        session.setAttribute(CurrentMember.SESSION_MEMBER_ID, member);
        session.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 0L);
        return session;
    }

    @Test void retiredUploadReturnsGoneWithoutWritingData() throws Exception {
        int before = db.queryForObject("SELECT COUNT(*) FROM user_video_uploads", Integer.class);
        long filesBefore;
        try (var paths = Files.walk(root)) {
            filesBefore = paths.filter(Files::isRegularFile).count();
        }
        mvc.perform(multipart("/api/uploads")
                .file(new MockMultipartFile("video", "attempt.mp4", "video/mp4", new byte[]{1, 2, 3}))
                .param("exerciseId", "PUSHUP"))
            .andExpect(status().isGone())
            .andExpect(jsonPath("$.message").exists());
        assertEquals(before, db.queryForObject("SELECT COUNT(*) FROM user_video_uploads", Integer.class));
        try (var paths = Files.walk(root)) {
            assertEquals(filesBefore, paths.filter(Files::isRegularFile).count());
        }
    }
    @Test void anonymousCannotReadEvenWithOwnerParameter() throws Exception {
        mvc.perform(get("/api/uploads/PUSHUP/{id}/video", common).param("userId", owner.toString()))
            .andExpect(status().isUnauthorized());
    }

    @Test void ownerCanReadBothFormalModesAndSeek() throws Exception {
        for (UUID id : new UUID[]{common, precision}) {
            mvc.perform(get("/api/uploads/PUSHUP/{id}/video", id).session(session(owner)))
                .andExpect(status().isOk()).andExpect(content().contentType("video/mp4"))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(content().bytes(new byte[]{1,2,3,4}));
            mvc.perform(get("/api/uploads/PUSHUP/{id}/video", id).session(session(owner)).header("Range", "bytes=1-2"))
                .andExpect(status().isPartialContent()).andExpect(content().bytes(new byte[]{2,3}));
        }
    }

    @Test void otherMemberCannotReadEvenWithForgedOwnerOrRange() throws Exception {
        for (UUID id : new UUID[]{common, precision}) {
            mvc.perform(get("/api/uploads/PUSHUP/{id}/video", id).session(session(other))
                .param("userId", owner.toString()).header("Range", "bytes=0-1"))
                .andExpect(status().isNotFound());
        }
    }

    @Test void wrongExerciseUnknownAndOwnerlessUploadsAreDenied() throws Exception {
        mvc.perform(get("/api/uploads/SQUAT/{id}/video", common).session(session(owner)))
            .andExpect(status().isNotFound());
        for (UUID id : new UUID[]{UUID.randomUUID(), studio, orphan}) {
            mvc.perform(get("/api/uploads/PUSHUP/{id}/video", id).session(session(owner)))
                .andExpect(status().isNotFound());
        }
    }

    @Test void conflictingOwnersAreDenied() throws Exception {
        db.update("INSERT INTO analysis_jobs VALUES (?, ?, 'COMMON_COMPARISON')", common, other);
        mvc.perform(get("/api/uploads/PUSHUP/{id}/video", common).session(session(owner)))
            .andExpect(status().isNotFound());
    }
}
