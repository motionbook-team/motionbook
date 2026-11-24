package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.MemberAuthService;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;

class AdminReviewAccessTest {
    @Test
    void administratorNeedsCurrentCredentialsAndWriteHeader() {
        UUID id = UUID.randomUUID();
        var auth = mock(MemberAuthService.class);
        when(auth.current(id)).thenReturn(new MemberAuthService.MemberView(id, "fixture@example.invalid", "ADMIN",
            null, null, 2L));
        var access = new AdminReviewAccess(new CurrentMember(auth));
        var request = new MockHttpServletRequest();
        assertEquals(HttpStatus.UNAUTHORIZED,
            assertThrows(ApiException.class, () -> access.requireAdmin(request, false)).status);

        var stale = new MockHttpSession();
        stale.setAttribute(CurrentMember.SESSION_MEMBER_ID, id);
        stale.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 1L);
        request.setSession(stale);
        assertEquals(HttpStatus.UNAUTHORIZED,
            assertThrows(ApiException.class, () -> access.requireAdmin(request, false)).status);
        assertTrue(stale.isInvalid());

        var fresh = new MockHttpSession();
        fresh.setAttribute(CurrentMember.SESSION_MEMBER_ID, id);
        fresh.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 2L);
        request.setSession(fresh);
        assertEquals(id, access.requireAdmin(request, false));
        assertEquals(HttpStatus.FORBIDDEN,
            assertThrows(ApiException.class, () -> access.requireAdmin(request, true)).status);
        request.addHeader("X-MotionBook-Auth", "1");
        assertEquals(id, access.requireAdmin(request, true));
    }
}
