package com.motionbook.auth;

import com.motionbook.auth.MemberAuthService.AuthFailure;
import com.motionbook.auth.MemberAuthService.MemberView;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.transaction.TransactionException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/auth/me")
class MemberProfileController {
    record NicknameChange(String nickname) {}
    record PasswordChange(String currentPassword, String newPassword) {}

    private final CurrentMember current;
    private final MemberAuthService auth;
    private final MemberProfileService profiles;
    private final MemberProfileImageStore images;

    MemberProfileController(CurrentMember current, MemberAuthService auth, MemberProfileService profiles,
                            MemberProfileImageStore images) {
        this.current = current;
        this.auth = auth;
        this.profiles = profiles;
        this.images = images;
    }

    @PatchMapping("/profile")
    ResponseEntity<MemberView> nickname(@RequestBody NicknameChange body, HttpServletRequest request) {
        requireChangeHeader(request);
        return member(profiles.updateNickname(current.require(request), body.nickname()));
    }

    @PutMapping("/profile-image")
    ResponseEntity<MemberView> upload(@RequestParam(name = "image", required = false) MultipartFile file,
                                      HttpServletRequest request) {
        requireChangeHeader(request);
        var signedIn = current.require(request);
        if (request.getContentType() == null
            || !MediaType.MULTIPART_FORM_DATA.isCompatibleWith(MediaType.parseMediaType(request.getContentType()))) {
            throw new MemberProfileFailure(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "UNSUPPORTED_IMAGE_TYPE",
                "이미지는 multipart/form-data의 image 필드로 전송해 주세요.");
        }
        return member(profiles.replaceImage(signedIn, images.prepare(file)));
    }

    @GetMapping("/profile-image")
    ResponseEntity<byte[]> image(HttpServletRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).varyBy(HttpHeaders.COOKIE)
            .header("X-Content-Type-Options", "nosniff").contentType(MediaType.IMAGE_JPEG)
            .body(profiles.readImage(current.require(request)));
    }

    @DeleteMapping("/profile-image")
    ResponseEntity<MemberView> delete(HttpServletRequest request) {
        requireChangeHeader(request);
        return member(profiles.deleteImage(current.require(request)));
    }

    @PostMapping("/password")
    ResponseEntity<Void> password(@RequestBody PasswordChange body, HttpServletRequest request) {
        requireChangeHeader(request);
        auth.changePassword(current.require(request), body.currentPassword(), body.newPassword());
        current.logout(request);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    @ExceptionHandler(AuthFailure.class)
    ResponseEntity<Map<String, String>> failure(AuthFailure error, HttpServletRequest request) {
        if (error.status == HttpStatus.UNAUTHORIZED) current.logout(request);
        String code = error instanceof MemberProfileFailure profile ? profile.code : "AUTH_REQUIRED";
        var response = ResponseEntity.status(error.status).cacheControl(CacheControl.noStore());
        if (error.status == HttpStatus.TOO_MANY_REQUESTS) response.header(HttpHeaders.RETRY_AFTER, "300");
        return response.body(Map.of("code", code, "message", error.getMessage()));
    }

    @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
    ResponseEntity<Map<String, String>> tooLarge(HttpServletRequest request) {
        return failure(new MemberProfileFailure(HttpStatus.PAYLOAD_TOO_LARGE, "PROFILE_IMAGE_TOO_LARGE",
            "프로필 이미지 변환 파일은 10 MiB 이하여야 합니다."), request);
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, HttpMediaTypeNotSupportedException.class,
        MultipartException.class, org.springframework.http.InvalidMediaTypeException.class})
    ResponseEntity<Map<String, String>> invalid(HttpServletRequest request) {
        return failure(MemberProfileFailure.invalid("요청 값을 확인해 주세요."), request);
    }

    @ExceptionHandler({DataAccessException.class, TransactionException.class})
    ResponseEntity<Map<String, String>> storage(HttpServletRequest request) {
        return failure(MemberProfileFailure.storageUnavailable(), request);
    }

    private static ResponseEntity<MemberView> member(MemberView member) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(member);
    }

    private static void requireChangeHeader(HttpServletRequest request) {
        if (!MemberAuthController.allowedAuthRequest(request)) {
            throw new MemberProfileFailure(HttpStatus.FORBIDDEN, "REQUEST_FORBIDDEN", "요청을 확인해 주세요.");
        }
    }
}
