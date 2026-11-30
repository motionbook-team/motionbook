package com.motionbook;

import com.motionbook.auth.MemberAuthService.AuthFailure;
import com.motionbook.auth.CurrentMember;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Map;
import java.util.UUID;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/analyses")
public class AnalysisResultController {
    private final AnalysisReportService reports;
    private final CurrentMember current;

    public AnalysisResultController(AnalysisReportService reports, CurrentMember current) {
        this.reports = reports;
        this.current = current;
    }

    @GetMapping("/{analysisId}/result")
    public Map<String, Object> result(
        @PathVariable UUID analysisId, HttpServletRequest request, HttpServletResponse response
    ) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        if (StudioResultSession.canRead(request, analysisId)) {
            return reports.studioResult(analysisId);
        }
        return reports.memberResult(analysisId, current.require(request).memberId());
    }

    @GetMapping("/{analysisId}/details")
    public Map<String, Object> details(
        @PathVariable UUID analysisId, HttpServletRequest request, HttpServletResponse response
    ) throws IOException {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return reports.commonDetails(analysisId, current.require(request).memberId());
    }

    @GetMapping("/{analysisId}/artifacts/{artifactKey}")
    public ResponseEntity<Resource> artifact(
        @PathVariable UUID analysisId,
        @PathVariable String artifactKey,
        HttpServletRequest request,
        HttpServletResponse response
    ) throws IOException {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        AnalysisReportService.ArtifactFile file = reports.memberArtifact(
            analysisId, current.require(request).memberId(), artifactKey
        );
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(file.mediaType()))
            .header(HttpHeaders.CONTENT_DISPOSITION, "inline")
            .body(new FileSystemResource(file.path()));
    }

    @ExceptionHandler(AuthFailure.class)
    ResponseEntity<Map<String, String>> authenticationFailure(AuthFailure failure) {
        return ResponseEntity.status(failure.getStatusCode()).body(Map.of("message", failure.getReason()));
    }
}
