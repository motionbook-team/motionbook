package com.motionbook;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Reject the retired upload route before multipart parsing or controller dispatch.
 * Keep a lightweight access log so remaining external callers can be identified after rollout.
 */
@Component
public class LegacyUploadRetirementFilter extends OncePerRequestFilter {
    private static final Logger LOG = LoggerFactory.getLogger(LegacyUploadRetirementFilter.class);
    private static final String MESSAGE =
        "This upload endpoint has been retired. Use the formal analysis upload flow.";

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI().substring(request.getContextPath().length());
        return !"POST".equalsIgnoreCase(request.getMethod())
            || !("/api/uploads".equals(path) || "/api/uploads/".equals(path));
    }

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain filterChain
    ) throws ServletException, IOException {
        LOG.warn(
            "Retired POST /api/uploads called: remoteAddress={}, userAgent={}, origin={}",
            request.getRemoteAddr(),
            request.getHeader("User-Agent"),
            request.getHeader("Origin")
        );
        response.setStatus(HttpStatus.GONE.value());
        response.setCharacterEncoding("UTF-8");
        response.setContentType("application/json");
        response.getWriter().write("{\"message\":\"" + MESSAGE + "\"}");
    }
}
