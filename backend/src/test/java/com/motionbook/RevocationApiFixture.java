package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.ExpertQualificationController;
import com.motionbook.auth.ExpertQualificationService;
import com.motionbook.auth.MemberAuthErrorHandler;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

final class RevocationApiFixture {
    private final JdbcTemplate db;
    private final UUID admin = UUID.randomUUID();
    private final MockMvc api;

    RevocationApiFixture(JdbcTemplate db, CurrentMember current, ExpertQualificationService service) {
        this.db = db;
        db.update("INSERT INTO members(member_id,email,password_hash,role) VALUES (?,?,?,'ADMIN')",
            admin, admin + "@revocation-test.invalid", "fixture-only");
        api = MockMvcBuilders.standaloneSetup(new ExpertQualificationController(current, service))
            .setControllerAdvice(new MemberAuthErrorHandler()).build();
    }

    void revoke(UUID member) {
        var session = new MockHttpSession();
        session.setAttribute(CurrentMember.SESSION_MEMBER_ID, admin);
        session.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 0L);
        assertDoesNotThrow(() -> api.perform(post("/api/admin/expert-qualifications/{id}/revoke", member)
                .session(session).header("X-MotionBook-Auth", "1")
                .contentType("application/json").content("{\"reason\":\"concurrency integration test\"}"))
            .andExpect(status().isOk()));
        assertEquals(1, db.queryForObject("""
            SELECT count(*) FROM expert_qualification_events WHERE member_id=? AND actor_member_id=?
            """, Integer.class, member, admin));
    }

    void cleanup() {
        db.update("DELETE FROM expert_qualification_events WHERE actor_member_id=?", admin);
        db.update("DELETE FROM members WHERE member_id=?", admin);
    }
}
