package com.motionbook.auth;

import java.awt.Color;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

@Component
class MemberProfileImageStore {
    private static final Logger log = LoggerFactory.getLogger(MemberProfileImageStore.class);
    private static final long MAX_BYTES = 10L * 1024 * 1024;
    private static final int MAX_DIMENSION = 12_000;
    private static final long MAX_PIXELS = 50_000_000;
    private static final int OUTPUT_SIZE = 256;

    private final Path root;

    MemberProfileImageStore(@Value("${motionbook.upload-dir:uploads}") String uploadDir) {
        root = Path.of(uploadDir).toAbsolutePath().normalize().resolve("member-profile-images");
    }

    byte[] prepare(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw MemberProfileFailure.invalid("프로필 이미지 파일을 선택해 주세요.");
        }
        if (file.getSize() > MAX_BYTES) {
            throw new MemberProfileFailure(HttpStatus.PAYLOAD_TOO_LARGE, "PROFILE_IMAGE_TOO_LARGE",
                "프로필 이미지 변환 파일은 10 MiB 이하여야 합니다.");
        }
        String declaredType = file.getContentType();
        if (!"image/jpeg".equals(declaredType) && !"image/png".equals(declaredType)) throw unsupported();

        BufferedImage input = decode(file, declaredType);
        BufferedImage output = new BufferedImage(OUTPUT_SIZE, OUTPUT_SIZE, BufferedImage.TYPE_INT_RGB);
        var graphics = output.createGraphics();
        try {
            graphics.setColor(Color.WHITE);
            graphics.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            int side = Math.min(input.getWidth(), input.getHeight());
            int x = (input.getWidth() - side) / 2;
            int y = (input.getHeight() - side) / 2;
            graphics.drawImage(input, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE, x, y, x + side, y + side, null);
        } finally {
            graphics.dispose();
            input.flush();
        }

        try (var bytes = new ByteArrayOutputStream()) {
            if (!ImageIO.write(output, "jpeg", bytes)) throw MemberProfileFailure.storageUnavailable();
            return bytes.toByteArray();
        } catch (IOException failure) {
            throw MemberProfileFailure.storageUnavailable();
        } finally {
            output.flush();
        }
    }

    private BufferedImage decode(MultipartFile file, String declaredType) {
        try (var raw = file.getInputStream(); var stream = new MemoryCacheImageInputStream(raw)) {
            var readers = ImageIO.getImageReaders(stream);
            if (!readers.hasNext()) throw unsupported();
            var reader = readers.next();
            try {
                String expectedFormat = "image/jpeg".equals(declaredType) ? "JPEG" : "PNG";
                if (!expectedFormat.equalsIgnoreCase(reader.getFormatName())) throw unsupported();

                reader.setInput(stream, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width <= 0 || height <= 0 || width > MAX_DIMENSION || height > MAX_DIMENSION
                    || (long) width * height > MAX_PIXELS) {
                    throw new MemberProfileFailure(HttpStatus.BAD_REQUEST, "PROFILE_IMAGE_DIMENSIONS_EXCEEDED",
                        "이미지는 가로·세로 12,000픽셀, 총 5,000만 픽셀 이하여야 합니다.");
                }

                var warned = new AtomicBoolean();
                reader.addIIOReadWarningListener((source, warning) -> warned.set(true));
                BufferedImage image = reader.read(0);
                if (image == null || warned.get()) {
                    if (image != null) image.flush();
                    throw invalidImage();
                }
                return image;
            } finally {
                reader.dispose();
            }
        } catch (IOException failure) {
            throw invalidImage();
        }
    }

    UUID save(byte[] contents) {
        Path temp = null;
        try {
            Files.createDirectories(root);
            UUID key = UUID.randomUUID();
            temp = Files.createTempFile(root, "profile-", ".tmp");
            Files.write(temp, contents, StandardOpenOption.TRUNCATE_EXISTING);
            Files.move(temp, path(key));
            return key;
        } catch (IOException failure) {
            throw MemberProfileFailure.storageUnavailable();
        } finally {
            if (temp != null) remove(temp);
        }
    }

    byte[] read(UUID key) {
        try (var stream = Files.newInputStream(path(key), LinkOption.NOFOLLOW_LINKS)) {
            byte[] contents = stream.readNBytes((int) MAX_BYTES + 1);
            if (contents.length == 0 || contents.length > MAX_BYTES) throw MemberProfileFailure.storageUnavailable();
            return contents;
        } catch (IOException failure) {
            throw MemberProfileFailure.storageUnavailable();
        }
    }

    void discard(UUID key) {
        if (key != null) remove(path(key));
    }

    private Path path(UUID key) {
        return root.resolve(key + ".jpg");
    }

    private void remove(Path file) {
        try {
            Files.deleteIfExists(file);
        } catch (IOException failure) {
            log.warn("Could not clean up an unreferenced member profile image.");
        }
    }

    private static MemberProfileFailure unsupported() {
        return new MemberProfileFailure(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "UNSUPPORTED_IMAGE_TYPE",
            "이미지를 JPEG로 변환할 수 없습니다. 다른 이미지 파일을 선택해 주세요.");
    }

    private static MemberProfileFailure invalidImage() {
        return new MemberProfileFailure(HttpStatus.BAD_REQUEST, "INVALID_PROFILE_IMAGE",
            "손상되었거나 읽을 수 없는 이미지입니다.");
    }
}
