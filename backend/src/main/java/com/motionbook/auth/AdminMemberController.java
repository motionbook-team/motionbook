package com.motionbook.auth;

import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

/** A-owned read-only API draft. No suspension, role changes or approval actions. */
@RestController
@RequestMapping("/api/admin/members")
public class AdminMemberController {
    private final CurrentMember current;
    private final AdminMemberRepository members;

    public AdminMemberController(CurrentMember current, AdminMemberRepository members) {
        this.current = current;
        this.members = members;
    }

    @GetMapping
    public ResponseEntity<AdminMemberRepository.MemberPage> list(
        @RequestParam(defaultValue = "") String q,
        @RequestParam(defaultValue = "") String role,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size,
        HttpServletRequest request
    ) {
        current.requireRole(request, "ADMIN");
        String query = q.strip().toLowerCase(Locale.ROOT);
        String selectedRole = role.strip().toUpperCase(Locale.ROOT);
        if (query.length() > 254 || page < 0 || size < 1 || size > 50
            || !(selectedRole.isEmpty() || Set.of("USER", "EXPERT", "ADMIN").contains(selectedRole))) {
            throw new MemberAuthService.AuthFailure(HttpStatus.BAD_REQUEST, "조회 조건을 확인해 주세요.");
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(members.list(query, selectedRole, page, size));
    }

    @GetMapping("/{memberId}")
    public ResponseEntity<AdminMemberRepository.MemberSummary> detail(
        @PathVariable UUID memberId, HttpServletRequest request
    ) {
        current.requireRole(request, "ADMIN");
        var member = members.find(memberId).orElseThrow(() ->
            new MemberAuthService.AuthFailure(HttpStatus.NOT_FOUND, "회원을 찾을 수 없습니다."));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(member);
    }
}
