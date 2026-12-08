package com.motionbook.auth;

import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class ExpertActivityAccess {
    private final CurrentMember current;
    private final JdbcTemplate db;

    public ExpertActivityAccess(CurrentMember current, JdbcTemplate db) {
        this.current = current;
        this.db = db;
    }

    public MemberAuthService.MemberView require(HttpServletRequest request) {
        var member = current.require(request);
        if (!"ADMIN".equals(member.role()) && !hasActiveQualification(member.memberId())) {
            throw new MemberAuthService.AuthFailure(HttpStatus.FORBIDDEN, "접근 권한이 없습니다.");
        }
        return member;
    }

    /** Checks a server-resolved member's qualification without authenticating a request or acquiring locks. */
    public boolean hasActiveQualification(UUID memberId) {
        return Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS (
                SELECT 1 FROM members WHERE member_id = ? AND qualification_status = 'ACTIVE'
            )
            """, Boolean.class, memberId));
    }
}
