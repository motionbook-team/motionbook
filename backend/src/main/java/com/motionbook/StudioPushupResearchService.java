package com.motionbook;

import java.time.Duration;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.multipart.MultipartFile;

/** Research-only PUSHUP model bridge. It does not replace the existing XGBoost workflow. */
@Service
public class StudioPushupResearchService {
    private static final Logger LOG = LoggerFactory.getLogger(StudioPushupResearchService.class);
    private static final long MAX_VIDEO_BYTES = 200L * 1024 * 1024;
    private final RestClient ai;

    public record ModelStatus(boolean ready, String exerciseId, String modelName,
                              String modelVersion, Integer trainingVideos,
                              boolean researchOnly, String error) {}

    public StudioPushupResearchService(
        @Value("${motionbook.studio-pushup.ai.base-url:http://127.0.0.1:8000}")
        String aiUrl
    ) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(3));
        factory.setReadTimeout(Duration.ofMinutes(8));
        this.ai = RestClient.builder().requestFactory(factory).baseUrl(aiUrl).build();
    }

    public ModelStatus status() {
        try {
            ModelStatus status = ai.get().uri("/internal/studio/pushup/model-status")
                .retrieve().body(ModelStatus.class);
            return status == null ? unavailable("AI 서버 응답이 비어 있습니다.") : status;
        } catch (RestClientException error) {
            LOG.warn("Push-up research model status unavailable: {}", error.toString());
            return unavailable("AI 서버에 연결할 수 없습니다.");
        }
    }

    public Map<String, Object> analyze(MultipartFile video) {
        if (video == null || video.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "분석할 영상을 선택해 주세요.");
        }
        if (video.getSize() > MAX_VIDEO_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "영상은 200MB 이하만 업로드할 수 있습니다.");
        }
        MediaType type = mediaType(video);
        if (type == null) {
            throw new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "MP4, MOV, WebM 영상만 분석할 수 있습니다.");
        }
        if (!status().ready()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "푸시업 연구 모델 또는 YOLO 가중치가 준비되지 않았습니다.");
        }
        try {
            Map<String, Object> result = ai.post()
                .uri("/internal/studio/pushup/analyze")
                .contentType(type)
                .body(video.getResource())
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
            if (result == null) {
                throw new ApiException(HttpStatus.BAD_GATEWAY, "AI 서버에서 분석 결과를 받지 못했습니다.");
            }
            return result;
        } catch (RestClientResponseException error) {
            HttpStatus status = HttpStatus.resolve(error.getStatusCode().value());
            throw new ApiException(status == null ? HttpStatus.BAD_GATEWAY : status,
                "푸시업 AI 분석에 실패했습니다. (" + error.getStatusCode().value() + ")");
        } catch (RestClientException error) {
            LOG.warn("Push-up research inference unavailable: {}", error.toString());
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AI 서버에 연결할 수 없습니다.");
        }
    }

    private static ModelStatus unavailable(String error) {
        return new ModelStatus(false, "PUSHUP", "YOLO26n + kinematic8",
            "kinematic8-20261121", 109, true, error);
    }

    private static MediaType mediaType(MultipartFile video) {
        String contentType = video.getContentType();
        if ("video/mp4".equalsIgnoreCase(contentType)) return MediaType.valueOf("video/mp4");
        if ("video/webm".equalsIgnoreCase(contentType)) return MediaType.valueOf("video/webm");
        if ("video/quicktime".equalsIgnoreCase(contentType)) return MediaType.valueOf("video/quicktime");

        String name = video.getOriginalFilename();
        if (name == null) return null;
        String lower = name.toLowerCase(java.util.Locale.ROOT);
        if (lower.endsWith(".mp4")) return MediaType.valueOf("video/mp4");
        if (lower.endsWith(".webm")) return MediaType.valueOf("video/webm");
        if (lower.endsWith(".mov")) return MediaType.valueOf("video/quicktime");
        return null;
    }
}
