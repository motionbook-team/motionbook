package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.MemberAuthService.AuthFailure;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class PlankNarrativeController {
    private final CurrentMember current;
    private final AnalysisReportService reports;
    private final PlankAnalysisClient plank;

    public PlankNarrativeController(CurrentMember current, AnalysisReportService reports, PlankAnalysisClient plank) {
        this.current = current;
        this.reports = reports;
        this.plank = plank;
    }

    @GetMapping("/api/analyses/{analysisId}/plank-narrative")
    Map<String, Object> narrative(
        @PathVariable UUID analysisId, @RequestParam(defaultValue = "summary") String view,
        HttpServletRequest request, HttpServletResponse response
    ) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        Map<String, Object> result = reports.memberResult(analysisId, current.require(request).memberId());
        if (!"PLANK".equals(result.get("exerciseId")) || !"PRECISION".equals(result.get("analysisMode"))
            || !"OBSERVATION".equals(result.get("resultKind"))) {
            throw new ApiException(HttpStatus.NOT_FOUND, "PLANK 수행 설명을 찾을 수 없습니다.");
        }
        if (!Set.of("summary", "detail").contains(view)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "설명 조회 형식을 확인해 주세요.");
        }
        Map<String, Object> data = plank.narrative(analysisId, view);
        if ("ABSENT".equals(data.get("status")) || "FAILED".equals(data.get("status"))) {
            return Map.of("status", data.get("status"));
        }
        if (!(result.get("plankDetails") instanceof Map<?, ?> details)
            || !(details.get("provenance") instanceof Map<?, ?> provenance)
            || !(provenance.get("userUploadId") instanceof String uploadId)
            || !(provenance.get("videoSha256") instanceof String videoHash)) {
            return Map.of("status", "ABSENT");
        }
        if (!analysisId.toString().equals(data.get("analysisId"))
            || !Objects.equals(result.get("algorithmVersion"), data.get("algorithmVersion"))
            || !uploadId.equals(data.get("userUploadId")) || !videoHash.equals(data.get("videoSha256"))
            || !"motionbook.plank.performance-narrative.v1".equals(data.get("schema"))) {
            return Map.of("status", "FAILED");
        }
        Map<String, Object> publicData = new LinkedHashMap<>(data);
        publicData.remove("userUploadId");
        publicData.remove("videoSha256");
        return publicData;
    }

    @ExceptionHandler(AuthFailure.class)
    ResponseEntity<Map<String, String>> authenticationFailure(AuthFailure failure) {
        return ResponseEntity.status(failure.getStatusCode()).body(Map.of("message", failure.getReason()));
    }
}
