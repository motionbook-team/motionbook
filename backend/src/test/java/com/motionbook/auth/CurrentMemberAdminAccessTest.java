package com.motionbook.auth;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class CurrentMemberAdminAccessTest {
    @Test
    void administratorCanUseExpertAndUserRoutes() {
        MemberAuthService auth = mock(MemberAuthService.class);
        CurrentMember current = new CurrentMember(auth);
        UUID id = UUID.randomUUID();
        var admin = mock(MemberAuthService.MemberView.class);
        when(admin.role()).thenReturn("ADMIN");
        when(auth.current(id)).thenReturn(admin);
        var request = new MockHttpServletRequest();
        request.getSession().setAttribute(CurrentMember.SESSION_MEMBER_ID, id);
        request.getSession().setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 0L);
        assertSame(admin, current.requireRole(request, "EXPERT"));
        assertSame(admin, current.requireRole(request, "USER"));
        assertSame(admin, current.requireRole(request, "ADMIN"));
    }

    @Test
    void normalUserCannotAccessExpertRoute() {
        MemberAuthService auth = mock(MemberAuthService.class);
        CurrentMember current = new CurrentMember(auth);
        UUID id = UUID.randomUUID();
        var member = mock(MemberAuthService.MemberView.class);
        when(member.role()).thenReturn("USER");
        when(auth.current(id)).thenReturn(member);
        var request = new MockHttpServletRequest();
        request.getSession().setAttribute(CurrentMember.SESSION_MEMBER_ID, id);
        request.getSession().setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 0L);
        assertThrows(MemberAuthService.AuthFailure.class,
            () -> current.requireRole(request, "EXPERT"));
    }
}
