package com.motionbook.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** A-owned opt-in helper; does not install filters on B/C endpoints. */
@Service
public class CurrentMember {
    public static final String SESSION_MEMBER_ID = "motionbook.auth.memberId";
    private final MemberAuthService auth;

    public CurrentMember(MemberAuthService auth) { this.auth = auth; }

    public MemberAuthService.MemberView require(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        Object id = null;
        try {
            id = session == null ? null : session.getAttribute(SESSION_MEMBER_ID);
            if (!(id instanceof UUID memberId)) throw unauthorized();
            // Read roles from the database, never from a request or session role.
            return auth.current(memberId);
        } catch (MemberAuthService.AuthFailure failure) {
            // A guest session can still hold Studio access. Invalidate stale member sessions only.
            if (id != null) end(session);
            throw failure;
        } catch (IllegalStateException expired) {
            throw unauthorized();
        }
    }

    public MemberAuthService.MemberView requireRole(HttpServletRequest request, String role) {
        var member = require(request);
        if (!role.equals(member.role()) && !"ADMIN".equals(member.role())) {
            throw new MemberAuthService.AuthFailure(HttpStatus.FORBIDDEN, "접근 권한이 없습니다.");
        }
        return member;
    }

    void establish(HttpServletRequest request, MemberAuthService.MemberView member) {
        end(request.getSession(false));
        HttpSession session = request.getSession(true);
        session.setMaxInactiveInterval(30 * 60);
        session.setAttribute(SESSION_MEMBER_ID, member.memberId());
    }

    void logout(HttpServletRequest request) { end(request.getSession(false)); }

    private void end(HttpSession session) {
        try {
            if (session != null) session.invalidate();
        } catch (IllegalStateException alreadyExpired) {
            // Concurrent logout and expiration can invalidate the same session.
        }
    }

    private MemberAuthService.AuthFailure unauthorized() {
        return new MemberAuthService.AuthFailure(HttpStatus.UNAUTHORIZED, "로그인이 필요합니다.");
    }
}
