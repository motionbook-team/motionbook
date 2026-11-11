package com.motionbook;

import java.io.IOException;
import java.nio.file.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

/**
 * 영상 파일 저장에 필요한 처리만 한곳에 모았습니다.
 *
 * 1. 파일 형식/용량 확인 -> 2. 임시 저장 -> 3. 영상 길이 확인 -> 4. 최종 저장
 * 원본 파일명은 서버 경로에 사용하지 않기 때문에 ../ 같은 경로 조작을 막습니다.
 * FFprobe(FFmpeg에 포함)가 실제 영상과 길이를 검사합니다.
 */
@Component
public class VideoFiles {
    private final Path directory;
    private final String ffprobe;

    public VideoFiles(@Value("${motionbook.upload-dir:uploads}") String uploadDir) {
        directory = Paths.get(uploadDir).toAbsolutePath().normalize();
        ffprobe = System.getenv().getOrDefault("MOTIONBOOK_FFPROBE", "ffprobe");
    }

    public record Saved(Path path, String originalName, double durationSeconds) {}

    public Saved save(MultipartFile video, UUID id, String group) throws IOException {
        if (video == null || video.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "영상 파일을 선택해 주세요.");
        }
        if (video.getSize() > 200L * 1024L * 1024L) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "200MB 이하 영상만 업로드할 수 있습니다.");
        }
        String name = safeName(video.getOriginalFilename());
        String ext = extension(name);
        Path destDir = directory.resolve(group);
        Files.createDirectories(destDir);
        Path temp = Files.createTempFile(destDir, "upload-", ext);
        try {
            video.transferTo(temp);
            double seconds = validateWithFfprobe(temp, ext);
            Path destination = destDir.resolve(id + ext);
            // 다른 UUID와 파일명이 겹칠 일은 극히 드물지만 덮어쓰기는 금지합니다.
            Files.move(temp, destination);
            return new Saved(destination, name, seconds);
        } finally {
            Files.deleteIfExists(temp);
        }
    }

    /** 영상 파일에 실제 영상 스트림이 있는지, 3분이 넘지 않는지 확인합니다. */
    private double validateWithFfprobe(Path file, String ext) throws IOException {
        List<String> cmd = List.of(ffprobe, "-v", "error",
            "-select_streams", "v:0", "-show_entries", "stream=codec_type:format=duration,format_name",
            "-of", "default=noprint_wrappers=1", file.toString());
        Process process;
        try {
            process = new ProcessBuilder(cmd).redirectErrorStream(true).start();
        } catch (IOException ex) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                "영상 검사 프로그램을 찾지 못했습니다. FFmpeg 설치를 확인해 주세요.");
        }
        try {
            if (!process.waitFor(20, TimeUnit.SECONDS)) {
                process.destroyForcibly();
                throw new ApiException(HttpStatus.BAD_REQUEST, "영상 검사 시간이 초과됐습니다.");
            }
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            process.destroyForcibly();
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "영상 검사가 중단됐습니다.");
        }
        String output = new String(process.getInputStream().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        if (process.exitValue() != 0 || !output.contains("codec_type=video")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "재생할 수 있는 영상 파일이 아닙니다.");
        }
        Map<String, String> fields = new HashMap<>();
        for (String line : output.split("\\R")) {
            int equal = line.indexOf('=');
            if (equal > 0) fields.put(line.substring(0, equal), line.substring(equal + 1));
        }
        String format = fields.getOrDefault("format_name", "").toLowerCase(Locale.ROOT);
        if (ext.equals(".webm") && !format.contains("webm")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "파일 확장자와 영상 형식이 다릅니다.");
        }
        if ((ext.equals(".mp4") || ext.equals(".mov")) && !format.contains("mov")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "파일 확장자와 영상 형식이 다릅니다.");
        }
        double seconds;
        try {
            seconds = Double.parseDouble(fields.getOrDefault("duration", ""));
        } catch (NumberFormatException ex) {
            // 브라우저 녹화 WebM은 길이 메타데이터가 없는 경우가 있습니다.
            // 이 경우 프레임을 다시 인코딩하지 않고 마지막 영상 패킷 시각을 확인합니다.
            if (!ext.equals(".webm")) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "영상 재생 시간을 확인할 수 없습니다.");
            }
            seconds = readWebmPacketDuration(file);
        }
        if (!Double.isFinite(seconds) || seconds <= 0 || seconds > 180.0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "영상 길이는 3분 이하만 허용됩니다.");
        }
        return seconds;
    }

    /**
     * WebM 파일의 마지막 영상 패킷 시간을 사용해 영상 길이를 확인합니다.
     * 출력은 임시 파일에 저장해 긴 영상에서도 프로세스 출력 버퍼가 막히지 않도록 합니다.
     */
    private double readWebmPacketDuration(Path video) throws IOException {
        Path result = Files.createTempFile("motionbook-probe-", ".txt");
        try {
            Process process = new ProcessBuilder(ffprobe, "-v", "error",
                "-select_streams", "v:0", "-show_packets",
                "-show_entries", "packet=pts_time,duration_time",
                "-of", "csv=p=0", video.toString())
                .redirectErrorStream(true)
                .redirectOutput(result.toFile())
                .start();
            try {
                if (!process.waitFor(30, TimeUnit.SECONDS)) {
                    process.destroyForcibly();
                    throw new ApiException(HttpStatus.BAD_REQUEST, "영상 검사 시간이 초과됐습니다.");
                }
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                process.destroyForcibly();
                throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "영상 검사가 중단됐습니다.");
            }
            if (process.exitValue() != 0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "영상 길이를 분석할 수 없습니다.");
            }
            double last = 0;
            try (java.io.BufferedReader reader = Files.newBufferedReader(result)) {
                String line;
                while ((line = reader.readLine()) != null) {
                    String[] parts = line.split(",");
                    if (parts.length < 2) continue;
                    try {
                        double position = Double.parseDouble(parts[0]);
                        double duration = Double.parseDouble(parts[1]);
                        if (Double.isFinite(position) && Double.isFinite(duration)) {
                            last = Math.max(last, position + duration);
                        }
                    } catch (NumberFormatException ignored) {
                        // 읽을 수 없는 패킷은 건너뛰고, 유효한 길이가 없으면 최종 거부합니다.
                    }
                }
            }
            return last;
        } finally {
            Files.deleteIfExists(result);
        }
    }

    public Path find(UUID id, String group) {
        for (String extension : List.of(".mp4", ".mov", ".webm")) {
            Path file = directory.resolve(group).resolve(id + extension);
            if (Files.isRegularFile(file)) return file;
        }
        throw new ApiException(HttpStatus.NOT_FOUND, "영상 파일을 찾을 수 없습니다.");
    }

    public void delete(UUID id, String group) throws IOException {
        for (String extension : List.of(".mp4", ".mov", ".webm")) {
            Files.deleteIfExists(directory.resolve(group).resolve(id + extension));
        }
    }

    private static String extension(String name) {
        String lowered = name.toLowerCase(Locale.ROOT);
        for (String ext : List.of(".mp4", ".mov", ".webm")) {
            if (lowered.endsWith(ext)) return ext;
        }
        throw new ApiException(HttpStatus.BAD_REQUEST, "MP4, MOV, WebM 영상만 업로드할 수 있습니다.");
    }

    public static String safeName(String name) {
        if (name == null) return "video";
        String normalized = name.replace('\\', '/');
        return normalized.substring(normalized.lastIndexOf('/') + 1);
    }
}
