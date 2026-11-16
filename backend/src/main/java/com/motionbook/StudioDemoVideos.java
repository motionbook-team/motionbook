package com.motionbook;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Studio portfolio footage comes exclusively from motion/, not from
 * the commercial reference_videos catalog.
 */
@Component
public class StudioDemoVideos {
    private static final Map<String, String> FILES = Map.of("PUSHUP", "push_up.mp4");
    private static final Map<String, String> TITLES = Map.of("PUSHUP", "푸쉬업 시연 기준 영상");
    private final Path directory;

    public record DemoReference(String exerciseId, String title, String videoUrl) {}

    public StudioDemoVideos(
        @Value("${motionbook.studio-demo.dir:../motion}") String location
    ) {
        this.directory = Paths.get(location).toAbsolutePath().normalize();
    }

    public Path require(String exerciseId) {
        String file = FILES.get(exerciseId);
        if (file == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "해당 운동의 시연 기준 영상이 없습니다.");
        }
        Path path = directory.resolve(file).normalize();
        if (!Files.isRegularFile(path)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "시연 기준 영상 파일을 찾을 수 없습니다.");
        }
        return path;
    }

    public List<DemoReference> available() {
        return FILES.keySet().stream()
            .filter(code -> Files.isRegularFile(directory.resolve(FILES.get(code))))
            .sorted()
            .map(code -> new DemoReference(
                code, TITLES.get(code),
                "/api/studio/demo-references/" + code + "/video"))
            .toList();
    }
}
