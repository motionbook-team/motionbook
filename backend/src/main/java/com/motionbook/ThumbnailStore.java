package com.motionbook;

import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.*;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

/** Disk-backed, stable thumbnail names; the image is accessible from every browser. */
@Component
public class ThumbnailStore {
    private final Path root;

    public ThumbnailStore(@Value("${motionbook.upload-dir:uploads}") String uploadDir) {
        root = Paths.get(uploadDir).toAbsolutePath().normalize().resolve("thumbnails");
    }

    public Path find(String kind, UUID id) {
        return root.resolve(kind).resolve(id + ".jpg");
    }

    public void save(String kind, UUID id, MultipartFile file) throws IOException {
        if (file == null || file.isEmpty() || file.getSize() > 8L * 1024 * 1024) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "대표 이미지는 8MB 이하여야 합니다.");
        }
        String type = file.getContentType();
        if (!"image/jpeg".equals(type) && !"image/png".equals(type)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "JPG 또는 PNG 이미지만 등록할 수 있습니다.");
        }
        BufferedImage input;
        try (var stream = file.getInputStream()) {
            input = ImageIO.read(stream);
        }
        if (input == null || input.getWidth() < 20 || input.getHeight() < 20
            || input.getWidth() > 6000 || input.getHeight() > 6000) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "유효한 이미지 파일이 아닙니다.");
        }
        BufferedImage resized = new BufferedImage(640, 360, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = resized.createGraphics();
        try {
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, 640, 360);
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            double scale = Math.max(640d / input.getWidth(), 360d / input.getHeight());
            int w = (int) Math.ceil(input.getWidth() * scale);
            int h = (int) Math.ceil(input.getHeight() * scale);
            g.drawImage(input, (640 - w) / 2, (360 - h) / 2, w, h, null);
        } finally {
            g.dispose();
        }

        Path destination = find(kind, id);
        Files.createDirectories(destination.getParent());
        Path temp = Files.createTempFile(destination.getParent(), "thumb-", ".jpg");
        try {
            if (!ImageIO.write(resized, "jpg", temp.toFile()))
                throw new IOException("Unable to encode thumbnail.");
            Files.move(temp, destination, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(temp);
        }
    }

    public void delete(String kind, UUID id) throws IOException {
        Files.deleteIfExists(find(kind, id));
    }
}
