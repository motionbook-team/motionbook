package com.motionbook.auth;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class MemberAuthController {
    public record Credentials(String email, String password) {}
    private final MemberAuthService auth;
    private final CurrentMember current;
    private final ExpertActivityAccess expertActivity;

    public MemberAuthController(MemberAuthService auth, CurrentMember current, ExpertActivityAccess expertActivity) {
        this.auth = auth;
        this.current = current;
        this.expertActivity = expertActivity;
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
        current.establish(request, member);
        return response(member);
    }

    @GetMapping("/me")
    public ResponseEntity<MemberAuthService.MemberView> me(HttpServletRequest request) {
        return response(current.require(request));
    }

    @GetMapping("/account/expert")
    public ResponseEntity<MemberAuthService.MemberView> expert(HttpServletRequest request) {
        return response(expertActivity.require(request));
    }

    @GetMapping("/account/admin")
    public ResponseEntity<MemberAuthService.MemberView> admin(HttpServletRequest request) {
        return response(current.requireRole(request, "ADMIN"));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request) {
        requireAuthHeader(request);
        current.logout(request);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private ResponseEntity<MemberAuthService.MemberView> response(MemberAuthService.MemberView member) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(member);
    }

    private void requireAuthHeader(HttpServletRequest request) {
        if (!allowedAuthRequest(request)) {
            throw new MemberAuthService.AuthFailure(HttpStatus.FORBIDDEN, "요청을 확인해 주세요.");
        }
    }

    static boolean allowedAuthRequest(HttpServletRequest request) {
        return "1".equals(request.getHeader("X-MotionBook-Auth"))
            && !"cross-site".equals(request.getHeader("Sec-Fetch-Site"));
    }
}
