package com.motionbook.auth;

import org.springframework.http.HttpStatus;

final class MemberProfileFailure extends MemberAuthService.AuthFailure {
    final String code;

    MemberProfileFailure(HttpStatus status, String code, String message) {
        super(status, message);
        this.code = code;
    }

    static MemberProfileFailure unauthenticated() {
        return new MemberProfileFailure(HttpStatus.UNAUTHORIZED, "AUTH_REQUIRED", "로그인이 필요합니다.");
    }

    static MemberProfileFailure invalid(String message) {
        return new MemberProfileFailure(HttpStatus.BAD_REQUEST, "INVALID_INPUT", message);
    }

    static MemberProfileFailure storageUnavailable() {
        return new MemberProfileFailure(HttpStatus.SERVICE_UNAVAILABLE, "STORAGE_UNAVAILABLE",
            "회원 정보 또는 이미지 저장소를 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.");
    }
}
