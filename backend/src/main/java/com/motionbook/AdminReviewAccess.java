package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.MemberAuthService.AuthFailure;
import com.motionbook.auth.MemberAuthService.MemberView;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class AdminReviewAccess {
    private final CurrentMember current;

    public AdminReviewAccess(CurrentMember current) {
        this.current = current;
    }

    public UUID requireAdmin(HttpServletRequest request, boolean modifying) {
        MemberView member;
        try {
            member = current.require(request);
        } catch (AuthFailure failure) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "관리자 로그인이 필요합니다.");
        }
        if (!"ADMIN".equals(member.role())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "관리자 권한이 필요합니다.");
        }
        if (modifying && (!"1".equals(request.getHeader("X-MotionBook-Auth"))
            || "cross-site".equals(request.getHeader("Sec-Fetch-Site")))) {
            throw new ApiException(HttpStatus.FORBIDDEN, "요청을 확인해 주세요.");
        }
        return member.memberId();
    }
}
