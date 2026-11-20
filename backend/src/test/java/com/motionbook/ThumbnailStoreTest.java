package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import javax.imageio.ImageIO;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import java.nio.file.Path;

class ThumbnailStoreTest {
    @TempDir Path folder;

    @Test
    void savesAndDeletesServerBackedCover() throws Exception {
        ThumbnailStore store = new ThumbnailStore(folder.toString());
        var source = new BufferedImage(128, 128, BufferedImage.TYPE_INT_RGB);
        var bytes = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(source, "png", bytes));
        var upload = new MockMultipartFile("thumbnail", "test.png", "image/png", bytes.toByteArray());
        UUID id = UUID.randomUUID();

        store.save("videos", id, upload);
        var file = store.find("videos", id);
        assertTrue(java.nio.file.Files.isRegularFile(file));
        var saved = ImageIO.read(file.toFile());
        assertEquals(640, saved.getWidth());
        assertEquals(360, saved.getHeight());
        store.delete("videos", id);
        assertFalse(java.nio.file.Files.exists(file));
    }

    @Test
    void rejectsNonImageFiles() {
        ThumbnailStore store = new ThumbnailStore(folder.toString());
        var upload = new MockMultipartFile("thumbnail", "fake.jpg", "text/plain", new byte[]{1,2,3});
        assertThrows(ApiException.class, () -> store.save("videos", UUID.randomUUID(), upload));
    }
}
