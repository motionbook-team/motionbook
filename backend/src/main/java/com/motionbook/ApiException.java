package com.motionbook;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** 사용자에게 전달할 오류와 HTTP 상태를 한 쌍으로 유지합니다. */
class ApiException extends RuntimeException {
    final HttpStatus status;

    ApiException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }
}

/** 모든 오류가 { "message": "..." } 형식으로 프론트에 전달되도록 합니다. */
@RestControllerAdvice
class ApiErrorHandler {
    @ExceptionHandler(ApiException.class)
    ResponseEntity<Map<String, String>> known(ApiException ex) {
        return ResponseEntity.status(ex.status).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
    ResponseEntity<Map<String, String>> tooLarge(HttpServletRequest request) {
        if (request.getRequestURI().equals(request.getContextPath() + "/api/auth/me/profile-image")) {
            return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE).cacheControl(CacheControl.noStore())
                .body(Map.of("code", "PROFILE_IMAGE_TOO_LARGE", "message", "프로필 이미지 변환 파일은 10 MiB 이하여야 합니다."));
        }
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
            .body(Map.of("message", "영상은 200MB 이하만 업로드할 수 있습니다."));
    }
}
