package com.motionbook;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class AdminReviewAccess {
    private static final String SESSION_MEMBER_ID = "motionbook.auth.memberId";
    private final JdbcTemplate db;

    public AdminReviewAccess(JdbcTemplate db) {
        this.db = db;
    }

    public UUID requireAdmin(HttpServletRequest request, boolean modifying) {
        HttpSession session = request.getSession(false);
        Object memberId = session == null ? null : session.getAttribute(SESSION_MEMBER_ID);
        if (!(memberId instanceof UUID id)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "관리자 로그인이 필요합니다.");
        }
        String role = db.query(
            "SELECT role FROM members WHERE member_id = ?",
            rs -> rs.next() ? rs.getString(1) : null, id
        );
        if (!"ADMIN".equals(role)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "관리자 권한이 필요합니다.");
        }
        if (modifying && (!"1".equals(request.getHeader("X-MotionBook-Auth"))
            || "cross-site".equals(request.getHeader("Sec-Fetch-Site")))) {
            throw new ApiException(HttpStatus.FORBIDDEN, "요청을 확인해 주세요.");
        }
        return id;
    }
}
