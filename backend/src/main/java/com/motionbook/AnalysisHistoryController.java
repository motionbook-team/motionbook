package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.MemberAuthService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

/** Listing only. Submission and individual-result authorization stay with their owners. */
@RestController
@RequestMapping("/api/analyses")
public class AnalysisHistoryController {
    private final CurrentMember members;
    private final AnalysisHistoryRepository history;
    public AnalysisHistoryController(CurrentMember members, AnalysisHistoryRepository history) {
        this.members = members;
        this.history = history;
    }

    @GetMapping
    public ResponseEntity<AnalysisHistoryResponse> mine(
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size, HttpServletRequest request
    ) {
        var member = members.require(request);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(history.mine(member.memberId(), page, size));
    }

    @ExceptionHandler(MemberAuthService.AuthFailure.class)
    ResponseEntity<Map<String, String>> authentication(MemberAuthService.AuthFailure failure) {
        return ResponseEntity.status(failure.getStatusCode()).cacheControl(CacheControl.noStore())
            .body(Map.of("message", failure.getMessage()));
    }

    @ExceptionHandler(ApiException.class)
    ResponseEntity<Map<String, String>> invalidPage(ApiException failure) {
        return ResponseEntity.status(failure.status).cacheControl(CacheControl.noStore())
            .body(Map.of("message", failure.getMessage()));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    ResponseEntity<Map<String, String>> invalidParameter() {
        return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
            .body(Map.of("message", "조회 조건을 확인해 주세요."));
    }
}
