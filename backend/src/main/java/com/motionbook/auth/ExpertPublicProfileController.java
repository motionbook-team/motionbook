package com.motionbook.auth;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/experts")
class ExpertPublicProfileController {
    private final CurrentMember current;
    private final ExpertPublicProfileService profiles;

    ExpertPublicProfileController(CurrentMember current, ExpertPublicProfileService profiles) {
        this.current = current;
        this.profiles = profiles;
    }

    @GetMapping
    ResponseEntity<ExpertApplicationService.Page<ExpertPublicProfileService.Card>> list(
        @RequestParam(defaultValue = "") String q, @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size, @RequestParam(defaultValue = "name") String sort
    ) {
        return noStore(profiles.list(q, page, size, sort));
    }

    @GetMapping("/{expertId}")
    ResponseEntity<ExpertPublicProfileService.Detail> detail(@PathVariable UUID expertId) {
        return noStore(profiles.detail(expertId));
    }

    @GetMapping("/{expertId}/profile-image")
    ResponseEntity<byte[]> photo(@PathVariable UUID expertId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .header("X-Content-Type-Options", "nosniff").contentType(MediaType.IMAGE_JPEG)
            .body(profiles.photo(expertId));
    }

    @GetMapping("/me/profile")
    ResponseEntity<ExpertPublicProfileService.OwnProfile> own(HttpServletRequest request) {
        return noStore(profiles.own(current.require(request).memberId()));
    }

    @PutMapping("/me/profile")
    ResponseEntity<ExpertPublicProfileService.OwnProfile> save(
        @RequestBody ExpertPublicProfileService.ProfileChange profile, HttpServletRequest request
    ) {
        var member = current.require(request);
        ExpertApplicationController.requireMutationHeader(request);
        return noStore(profiles.save(member.memberId(), profile));
    }

    @ExceptionHandler(MemberAuthService.AuthFailure.class)
    ResponseEntity<Map<String, String>> authFailure(MemberAuthService.AuthFailure error) {
        String code = error instanceof MemberProfileFailure failure ? failure.code : error.status.name();
        return ResponseEntity.status(error.status).cacheControl(CacheControl.noStore())
            .body(Map.of("code", code, "message", error.getMessage()));
    }

    private static <T> ResponseEntity<T> noStore(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
