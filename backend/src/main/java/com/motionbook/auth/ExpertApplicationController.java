package com.motionbook.auth;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class ExpertApplicationController {
    private final CurrentMember current;
    private final ExpertApplicationService applications;

    public ExpertApplicationController(CurrentMember current, ExpertApplicationService applications) {
        this.current = current;
        this.applications = applications;
    }

    @PostMapping("/expert-applications")
    public ResponseEntity<ExpertApplicationService.OwnApplication> submit(HttpServletRequest request) {
        var member = current.require(request);
        requireMutationHeader(request);
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
            .body(applications.submit(member.memberId()));
    }

    @GetMapping("/expert-applications/me")
    public ResponseEntity<ExpertApplicationService.Summary> summary(HttpServletRequest request) {
        return noStore(applications.summary(current.require(request)));
    }

    @GetMapping("/expert-applications/me/history")
    public ResponseEntity<ExpertApplicationService.Page<ExpertApplicationService.OwnApplication>> history(
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size,
        HttpServletRequest request
    ) {
        UUID memberId = current.require(request).memberId();
        validatePage(page, size);
        return noStore(applications.ownHistory(memberId, page, size));
    }

    @GetMapping("/admin/expert-applications")
    public ResponseEntity<ExpertApplicationService.Page<ExpertApplicationService.Application>> list(
        @RequestParam(defaultValue = "PENDING") String status,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size,
        HttpServletRequest request
    ) {
        current.requireRole(request, "ADMIN");
        validatePage(page, size);
        return noStore(applications.list(status, page, size));
    }

    @GetMapping("/admin/expert-applications/{applicationId}")
    public ResponseEntity<ExpertApplicationService.Application> detail(
        @PathVariable UUID applicationId, HttpServletRequest request
    ) {
        current.requireRole(request, "ADMIN");
        return noStore(applications.detail(applicationId));
    }

    @PostMapping("/admin/expert-applications/{applicationId}/approve")
    public ResponseEntity<ExpertApplicationService.Application> approve(
        @PathVariable UUID applicationId, HttpServletRequest request
    ) {
        return review(applicationId, request, ExpertApplicationService.Decision.APPROVED);
    }

    @PostMapping("/admin/expert-applications/{applicationId}/reject")
    public ResponseEntity<ExpertApplicationService.Application> reject(
        @PathVariable UUID applicationId, HttpServletRequest request
    ) {
        return review(applicationId, request, ExpertApplicationService.Decision.REJECTED);
    }

    @PostMapping("/admin/expert-applications/{applicationId}/reapply")
    public ResponseEntity<ExpertApplicationService.Application> reapply(
        @PathVariable UUID applicationId, HttpServletRequest request
    ) {
        UUID actor = current.requireRole(request, "ADMIN").memberId();
        requireMutationHeader(request);
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
            .body(applications.reapply(applicationId, actor));
    }

    @ExceptionHandler(ExpertApplicationService.Conflict.class)
    public ResponseEntity<Map<String, String>> conflict(ExpertApplicationService.Conflict failure) {
        return ResponseEntity.status(HttpStatus.CONFLICT).cacheControl(CacheControl.noStore())
            .body(Map.of("code", failure.code, "message", failure.getMessage()));
    }

    private ResponseEntity<ExpertApplicationService.Application> review(
        UUID id, HttpServletRequest request, ExpertApplicationService.Decision decision
    ) {
        UUID reviewer = current.requireRole(request, "ADMIN").memberId();
        requireMutationHeader(request);
        return noStore(applications.review(id, reviewer, decision));
    }

    static void requireMutationHeader(HttpServletRequest request) {
        if (!"1".equals(request.getHeader("X-MotionBook-Auth"))
            || "cross-site".equals(request.getHeader("Sec-Fetch-Site"))) {
            throw new MemberAuthService.AuthFailure(HttpStatus.FORBIDDEN, "요청을 확인해 주세요.");
        }
    }

    private static void validatePage(int page, int size) {
        if (page < 0 || size < 1 || size > 50) {
            throw new MemberAuthService.AuthFailure(HttpStatus.BAD_REQUEST, "조회 조건을 확인해 주세요.");
        }
    }

    private static <T> ResponseEntity<T> noStore(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
