package com.motionbook;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.UUID;

final class StudioResultSession {
    private static final String KEY_PREFIX = "motionbook.studio.result.";

    private StudioResultSession() {}

    static void grant(HttpServletRequest request, UUID analysisId) {
        request.getSession(true).setAttribute(KEY_PREFIX + analysisId, Boolean.TRUE);
    }

    static boolean canRead(HttpServletRequest request, UUID analysisId) {
        HttpSession session = request.getSession(false);
        try {
            return session != null && Boolean.TRUE.equals(session.getAttribute(KEY_PREFIX + analysisId));
        } catch (IllegalStateException expired) {
            return false;
        }
    }
}
