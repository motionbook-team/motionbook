package com.motionbook.auth;

import jakarta.servlet.http.HttpServletRequest;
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

        // Keep existing role-based access during the USER + ACTIVE rollout.
        // Legacy EXPERT qualification policy is still pending.
        if ("EXPERT".equals(member.role()) || "ADMIN".equals(member.role())) {
            return member;
        }
        if ("USER".equals(member.role()) && Boolean.TRUE.equals(db.queryForObject("""
            SELECT EXISTS (
                SELECT 1 FROM expert_qualifications WHERE member_id = ? AND status = 'ACTIVE'
            )
            """, Boolean.class, member.memberId()))) {
            return member;
        }
        throw new MemberAuthService.AuthFailure(HttpStatus.FORBIDDEN, "접근 권한이 없습니다.");
    }
}
