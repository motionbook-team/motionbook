package com.motionbook.auth;

import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/expert-qualifications")
public class ExpertQualificationController {
    record RevokeRequest(String reason) {}

    private final CurrentMember current;
    private final ExpertQualificationService qualifications;

    public ExpertQualificationController(CurrentMember current, ExpertQualificationService qualifications) {
        this.current = current;
        this.qualifications = qualifications;
    }

    @PostMapping(value = "/{memberId}/revoke", consumes = "application/json")
    public ResponseEntity<ExpertQualificationService.Qualification> revoke(
        @PathVariable String memberId, @RequestBody RevokeRequest body, HttpServletRequest request
    ) {
        UUID actor = current.requireRole(request, "ADMIN").memberId();
        ExpertApplicationController.requireMutationHeader(request);
        UUID target = targetId(memberId);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(qualifications.revoke(target, actor, body.reason()));
    }

    private static UUID targetId(String value) {
        try {
            UUID id = UUID.fromString(value);
            if (id.toString().equalsIgnoreCase(value)) return id;
        } catch (IllegalArgumentException invalid) {
            // All malformed UUIDs return the same response.
        }
        throw new MemberAuthService.AuthFailure(HttpStatus.BAD_REQUEST, "회원 ID를 확인해 주세요.");
    }

}
