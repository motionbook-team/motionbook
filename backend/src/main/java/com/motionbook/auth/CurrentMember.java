package com.motionbook.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** Resolves identity and the current role for protected endpoints. */
@Service
public class CurrentMember {
    public static final String SESSION_MEMBER_ID = "motionbook.auth.memberId";
    public static final String SESSION_CREDENTIAL_VERSION = "motionbook.auth.credentialVersion";
    private final MemberAuthService auth;

    public CurrentMember(MemberAuthService auth) { this.auth = auth; }

    public MemberAuthService.MemberView require(HttpServletRequest request) {
        return resolve(request, false);
    }

    /** Checks a signed-in session without requiring a session from a Studio guest. */
    public void validateIfSignedIn(HttpServletRequest request) {
        resolve(request, true);
    }

    private MemberAuthService.MemberView resolve(HttpServletRequest request, boolean allowGuest) {
        HttpSession session = request.getSession(false);
        boolean hasMemberIdentity = false;
        try {
            Object id = session == null ? null : session.getAttribute(SESSION_MEMBER_ID);
            Object version = session == null ? null : session.getAttribute(SESSION_CREDENTIAL_VERSION);
            hasMemberIdentity = id != null || version != null;
            if (!hasMemberIdentity && allowGuest) return null;
            if (!(id instanceof UUID memberId) || !(version instanceof Long credentialVersion)) {
                throw MemberProfileFailure.unauthenticated();
            }
            var member = auth.current(memberId);
            if (member.credentialVersion() != credentialVersion) {
                throw MemberProfileFailure.unauthenticated();
            }
            return member;
        } catch (MemberAuthService.AuthFailure failure) {
            // Preserve Studio guest sessions; invalidate only stale member sessions.
            if (hasMemberIdentity) end(session);
            throw failure;
        } catch (IllegalStateException expired) {
            throw MemberProfileFailure.unauthenticated();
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
        session.setAttribute(SESSION_CREDENTIAL_VERSION, member.credentialVersion());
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
}
