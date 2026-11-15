package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;

class AdminReviewAccessTest {
    @Test
    void anonymousAndOrdinaryMembersCannotReview() {
        var source = new DriverManagerDataSource(
            "jdbc:h2:mem:admin_access_" + UUID.randomUUID() + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1", "sa", "");
        var db = new JdbcTemplate(source);
        db.execute("CREATE TABLE members(member_id UUID PRIMARY KEY, role VARCHAR(16) NOT NULL)");
        UUID user = UUID.randomUUID();
        UUID admin = UUID.randomUUID();
        db.update("INSERT INTO members(member_id, role) VALUES (?, ?)", user, "USER");
        db.update("INSERT INTO members(member_id, role) VALUES (?, ?)", admin, "ADMIN");

        var access = new AdminReviewAccess(db);
        var request = new MockHttpServletRequest();
        assertThrows(ApiException.class, () -> access.requireAdmin(request, false));

        var session = new MockHttpSession();
        session.setAttribute("motionbook.auth.memberId", user);
        request.setSession(session);
        assertThrows(ApiException.class, () -> access.requireAdmin(request, false));

        session.setAttribute("motionbook.auth.memberId", admin);
        assertEquals(admin, access.requireAdmin(request, false));
        assertThrows(ApiException.class, () -> access.requireAdmin(request, true));
        request.addHeader("X-MotionBook-Auth", "1");
        assertEquals(admin, access.requireAdmin(request, true));
    }
}
