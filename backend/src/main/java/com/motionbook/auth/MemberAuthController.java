package com.motionbook.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class MemberAuthController {
    public record Credentials(String email, String password) {}

    private static final String MEMBER_ID = "motionbook.auth.memberId";
    private static final Logger log = LoggerFactory.getLogger(MemberAuthController.class);
    private final MemberAuthService auth;

    public MemberAuthController(MemberAuthService auth) {
        this.auth = auth;
    }

    @PostMapping(value = "/signup", consumes = "application/json")
    public ResponseEntity<MemberAuthService.MemberView> signup(
        @RequestBody Credentials body, HttpServletRequest request
    ) {
        requireAuthHeader(request);
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
            .body(auth.register(body.email(), body.password()));
    }

    @PostMapping(value = "/login", consumes = "application/json")
    public ResponseEntity<MemberAuthService.MemberView> login(
        @RequestBody Credentials body, HttpServletRequest request
    ) {
        requireAuthHeader(request);
        var member = auth.login(body.email(), body.password());
        HttpSession previous = request.getSession(false);
        if (previous != null) previous.invalidate();
        HttpSession session = request.getSession(true);
        session.setMaxInactiveInterval(30 * 60);
        session.setAttribute(MEMBER_ID, member.memberId());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(member);
    }

    @GetMapping("/me")
    public ResponseEntity<MemberAuthService.MemberView> me(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        Object id = session == null ? null : session.getAttribute(MEMBER_ID);
        if (!(id instanceof UUID memberId)) {
            throw new MemberAuthService.AuthFailure(HttpStatus.UNAUTHORIZED, "로그인이 필요합니다.");
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(auth.current(memberId));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request) {
        requireAuthHeader(request);
        HttpSession session = request.getSession(false);
        if (session != null) session.invalidate();
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private void requireAuthHeader(HttpServletRequest request) {
        // Same-origin clients send this header. Cross-origin scripts require CORS permission.
        if (!"1".equals(request.getHeader("X-MotionBook-Auth"))
            || "cross-site".equals(request.getHeader("Sec-Fetch-Site"))) {
            throw new MemberAuthService.AuthFailure(HttpStatus.FORBIDDEN, "요청을 확인해 주세요.");
        }
    }

    @ExceptionHandler(MemberAuthService.AuthFailure.class)
    public ResponseEntity<Map<String, String>> known(MemberAuthService.AuthFailure error) {
        return ResponseEntity.status(error.status).cacheControl(CacheControl.noStore())
            .body(Map.of("message", error.getMessage()));
    }

    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<Map<String, String>> database(DataAccessException error) {
        log.warn("Member database request failed", error);
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).cacheControl(CacheControl.noStore())
            .body(Map.of("message", "회원 서비스를 준비하고 있습니다. 잠시 후 다시 시도해 주세요."));
    }
}
