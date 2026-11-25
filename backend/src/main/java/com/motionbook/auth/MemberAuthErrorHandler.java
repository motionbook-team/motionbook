package com.motionbook.auth;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

/** Scoped to A's controllers, preserving B/C error handling. */
@RestControllerAdvice(basePackages = "com.motionbook.auth")
public class MemberAuthErrorHandler {
    private static final Logger log = LoggerFactory.getLogger(MemberAuthErrorHandler.class);

    @ExceptionHandler(MemberAuthService.AuthFailure.class)
    public ResponseEntity<Map<String, String>> known(MemberAuthService.AuthFailure failure, HttpServletRequest request) {
        if (isMe(request) && failure.status == HttpStatus.UNAUTHORIZED) {
            return meError(HttpStatus.UNAUTHORIZED, "AUTH_REQUIRED", failure.getMessage());
        }
        return message(failure.status, failure.getMessage());
    }

    @ExceptionHandler({MethodArgumentTypeMismatchException.class, HttpMessageNotReadableException.class})
    public ResponseEntity<Map<String, String>> invalid(Exception failure) {
        return message(HttpStatus.BAD_REQUEST, "요청 값을 확인해 주세요.");
    }

    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<Map<String, String>> database(DataAccessException failure, HttpServletRequest request) {
        if (isMe(request)) {
            var error = MemberProfileFailure.storageUnavailable();
            return meError(error.status, error.code, error.getMessage());
        }
        log.warn("Member database request failed", failure);
        return message(HttpStatus.SERVICE_UNAVAILABLE,
            "회원 서비스에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.");
    }

    private boolean isMe(HttpServletRequest request) {
        return request.getRequestURI().equals(request.getContextPath() + "/api/auth/me");
    }

    private ResponseEntity<Map<String, String>> meError(HttpStatus status, String code, String message) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore())
            .body(Map.of("code", code, "message", message));
    }

    private ResponseEntity<Map<String, String>> message(HttpStatus status, String message) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore())
            .body(Map.of("message", message));
    }
}
