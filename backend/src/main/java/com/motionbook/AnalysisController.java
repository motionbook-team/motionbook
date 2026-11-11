package com.motionbook;

import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/**
 * 사용자 영상의 실제 AI 분석 연결 지점입니다.
 *
 * 사용자 파일을 저장하는 작업은 UploadController에서 이미 처리합니다.
 * 이 API는 종목별 YOLO 분석 서버와 유현호 결과 저장 API가 연결되면 동작합니다.
 *
 * 아직 없는 AI 분석을 실행한 것처럼 속이거나, 가짜 점수를 만들지 않습니다.
 */
@RestController
@RequestMapping("/api/analyses")
public class AnalysisController {
    private final ReferenceController references;

    public AnalysisController(ReferenceController references) {
        this.references = references;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public void submit(
        @RequestParam UUID referenceId,
        @RequestParam MultipartFile video
    ) {
        // 준비되지 않은 기준 영상은 분석에 사용하지 못합니다.
        references.requireReady(referenceId);
        throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
            "AI 분석 서버가 아직 연결되지 않았습니다. 영상 저장 기능은 이용할 수 있습니다.");
    }

    @GetMapping("/{analysisId}/status")
    public void status(@PathVariable UUID analysisId) {
        throw new ApiException(HttpStatus.NOT_FOUND, "아직 분석을 시작한 요청이 없습니다.");
    }
}
