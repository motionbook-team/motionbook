package com.motionbook.auth;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@EnabledIfEnvironmentVariable(named = "MOTIONBOOK_MEMBER_PROFILE_PG_TEST", matches = "true")
@SpringBootTest
class MemberProfilePostgresTest {
    private static final String ME = "/api/auth/me";
    private static final String IMAGE = ME + "/profile-image";
    private static final String CHANGE = ME + "/password";
    private static final String AUTH = "X-MotionBook-Auth";
    private static final Path FILES = Path.of("target/member-profile-" + UUID.randomUUID()).toAbsolutePath();
    private static final Path IMAGE_ROOT = FILES.resolve("member-profile-images");
    private static final JsonMapper JSON = new JsonMapper();

    @DynamicPropertySource
    static void isolated(DynamicPropertyRegistry properties) {
        String url = System.getenv("MOTIONBOOK_MEMBER_PROFILE_TEST_URL");
        assertNotNull(url);
        assertTrue(url.matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/motionbook_member_profile_test"));
        properties.add("spring.datasource.url", () -> url);
        properties.add("spring.datasource.username", () -> System.getenv("MOTIONBOOK_DB_USER"));
        properties.add("spring.datasource.password", () -> System.getenv("MOTIONBOOK_DB_PASSWORD"));
        properties.add("motionbook.upload-dir", FILES::toString);
        properties.add("motionbook.data-dir", () -> FILES.resolve("data").toString());
    }

    @Autowired WebApplicationContext context;
    @Autowired JdbcTemplate db;
    @Autowired MemberAuthService auth;
    @Autowired CurrentMember current;
    MockMvc mvc;

    record Account(UUID memberId, String email, String password, MockHttpSession session) {}

    @BeforeEach
    void setup() {
        assertEquals("motionbook_member_profile_test", db.queryForObject("SELECT current_database()", String.class));
        assertEquals(1, db.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version = '17' AND success", Integer.class));
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void nicknamePreservesIdentityAndAllowsDuplicates() throws Exception {
        var a = account("USER");
        var b = account("USER");
        mvc.perform(get(ME).session(a.session)).andExpect(status().isOk())
            .andExpect(jsonPath("$.nickname").value((String) null))
            .andExpect(jsonPath("$.profileImageUrl").value((String) null))
            .andExpect(jsonPath("$.credentialVersion").doesNotHaveJsonPath());
        String body = """
            {"nickname":"  Café 한글  ","memberId":"%s","role":"ADMIN","email":"other@example.invalid",
            "credentialVersion":45,"passwordHash":"unused","qualificationStatus":"ACTIVE"}
            """.formatted(b.memberId);
        mvc.perform(patch(ME + "/profile").session(a.session).header(AUTH, "1")
            .contentType("application/json").content(body))
            .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(jsonPath("$.memberId").value(a.memberId.toString()))
            .andExpect(jsonPath("$.role").value("USER")).andExpect(jsonPath("$.email").value(a.email))
            .andExpect(jsonPath("$.nickname").value("Café 한글"));
        nickname(b, "Café 한글").andExpect(status().isOk());
        nickname(a, "😀".repeat(30)).andExpect(status().isOk());
        for (String candidate : new String[] {"A", "가".repeat(31), "a\u202Eb", "a\u0000b", "a\u200Bb"}) {
            nickname(a, candidate).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_INPUT"));
        }
        assertEquals(0L, version(a));
        assertEquals(0, db.queryForObject("SELECT count(*) FROM members WHERE member_id = ? AND qualification_status IS NOT NULL",
            Integer.class, a.memberId));
    }

    @Test
    void profileImagesArePrivateAndRejectInvalidFiles() throws Exception {
        var a = account("USER");
        var b = account("USER");
        mvc.perform(get(IMAGE).session(a.session)).andExpect(status().isNotFound())
            .andExpect(jsonPath("$.code").value("PROFILE_IMAGE_NOT_FOUND"));
        mvc.perform(get(IMAGE)).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("AUTH_REQUIRED"));

        String firstUrl = imageUpload(a, "image/png", pixels("png", Color.RED, 70, 33))
            .andExpect(status().isOk()).andExpect(jsonPath("$.profileImageUrl").isString())
            .andExpect(jsonPath("$.profileImageKey").doesNotHaveJsonPath()).andReturn().getResponse().getContentAsString();
        String firstKey = key(a);
        var response = mvc.perform(get(IMAGE).session(a.session)).andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store")).andExpect(header().string("Vary", "Cookie"))
            .andExpect(header().doesNotExist("ETag")).andExpect(content().contentType("image/jpeg")).andReturn();
        var decoded = ImageIO.read(new ByteArrayInputStream(response.getResponse().getContentAsByteArray()));
        assertEquals(256, decoded.getWidth());
        assertEquals(256, decoded.getHeight());
        assertTrue(decoded.getRGB(100, 100) != Color.WHITE.getRGB());
        mvc.perform(get(IMAGE).session(b.session).param("memberId", a.memberId.toString()).param("key", firstKey))
            .andExpect(status().isNotFound());
        mvc.perform(delete(IMAGE).session(b.session).header(AUTH, "1").param("memberId", a.memberId.toString()))
            .andExpect(status().isOk());
        assertEquals(firstKey, key(a));

        imageUpload(a, "image/webp", new byte[] {1, 2})
            .andExpect(status().isUnsupportedMediaType()).andExpect(jsonPath("$.code").value("UNSUPPORTED_IMAGE_TYPE"));
        imageUpload(a, "image/jpeg", pixels("png", Color.RED, 20, 20))
            .andExpect(status().isUnsupportedMediaType()).andExpect(jsonPath("$.code").value("UNSUPPORTED_IMAGE_TYPE"));
        byte[] png = pixels("png", Color.RED, 20, 20);
        imageUpload(a, "image/png", java.util.Arrays.copyOf(png, 40))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_PROFILE_IMAGE"));
        imageUpload(a, "image/png", pixels("png", Color.GREEN, 5000, 1)).andExpect(status().isOk());
        imageUpload(a, "image/png", new byte[10 * 1024 * 1024 + 1])
            .andExpect(status().isPayloadTooLarge()).andExpect(jsonPath("$.code").value("PROFILE_IMAGE_TOO_LARGE"));
        imageUpload(a, "image/png", pixels("png", Color.RED, 12001, 1))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("PROFILE_IMAGE_DIMENSIONS_EXCEEDED"));

        String secondUrl = imageUpload(a, "image/jpeg", pixels("jpeg", Color.BLUE, 20, 40))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertNotEquals(JSON.readTree(firstUrl).get("profileImageUrl"), JSON.readTree(secondUrl).get("profileImageUrl"));
        assertFalse(Files.exists(IMAGE_ROOT.resolve(firstKey + ".jpg")));
        for (int i = 0; i < 2; i++) {
            mvc.perform(delete(IMAGE).session(a.session).header(AUTH, "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.profileImageUrl").value((String) null));
        }
        imageUpload(a, "image/png", png).andExpect(status().isOk());
        mvc.perform(post("/api/auth/logout").session(a.session).header(AUTH, "1")).andExpect(status().isNoContent());
        mvc.perform(get(IMAGE).header("If-None-Match", "*")).andExpect(status().isUnauthorized())
            .andExpect(header().string("Cache-Control", "no-store"));
    }

    @Test
    void imageReplacementRollsBackOnStorageAndDatabaseFailure() throws Exception {
        var a = account("USER");
        var png = pixels("png", Color.RED, 10, 10);
        imageUpload(a, "image/png", png).andExpect(status().isOk());
        String previous = key(a);
        Set<String> before = imageFiles();

        Path backup = IMAGE_ROOT.resolveSibling("temporarily-unavailable");
        Files.move(IMAGE_ROOT, backup);
        Files.createFile(IMAGE_ROOT);
        try {
            imageUpload(a, "image/png", png).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("STORAGE_UNAVAILABLE"));
            assertEquals(previous, key(a));
        } finally {
            Files.deleteIfExists(IMAGE_ROOT);
            Files.move(backup, IMAGE_ROOT);
        }

        db.execute("ALTER TABLE members ADD CONSTRAINT fixture_existing_image_only CHECK (member_id <> '"
            + a.memberId + "' OR profile_image_key IS NULL OR profile_image_key = '" + previous + "')");
        try {
            imageUpload(a, "image/png", png).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("STORAGE_UNAVAILABLE"));
            assertEquals(previous, key(a));
            assertEquals(before, imageFiles());
        } finally {
            db.execute("ALTER TABLE members DROP CONSTRAINT fixture_existing_image_only");
        }
        mvc.perform(get(IMAGE).session(a.session)).andExpect(status().isOk());
    }

    @Test
    void concurrentReplacementAndDeletionKeepTheDatabaseAndFilesConsistent() throws Exception {
        var a = account("USER");
        var png = pixels("png", Color.RED, 10, 10);
        imageUpload(a, "image/png", png).andExpect(status().isOk());
        String first = key(a);
        Set<String> initial = imageFiles();

        var results = simultaneously(
            () -> imageUpload(a, "image/png", png).andReturn().getResponse().getStatus(),
            () -> mvc.perform(delete(IMAGE).session(a.session).header(AUTH, "1")).andReturn().getResponse().getStatus());
        assertArrayEquals(new int[] {200, 200}, results);
        String current = key(a);
        var expected = new java.util.HashSet<>(initial);
        expected.remove(first + ".jpg");
        if (current != null) expected.add(current + ".jpg");
        assertEquals(expected, imageFiles());
        mvc.perform(get(IMAGE).session(a.session)).andExpect(status().is(current == null ? 404 : 200));
    }

    @Test
    void passwordChangeRejectsTwoOldSessionsAndMissingVersion() throws Exception {
        var admin = account("ADMIN");
        var otherSession = login(admin.email, admin.password);
        var oldGuest = new MockHttpSession();
        oldGuest.setAttribute(CurrentMember.SESSION_MEMBER_ID, admin.memberId);
        mvc.perform(get(ME).session(oldGuest)).andExpect(status().isUnauthorized());
        assertTrue(oldGuest.isInvalid());
        mvc.perform(get("/api/auth/account/admin").session(otherSession)).andExpect(status().isOk());

        password(admin, "incorrect value", " next password ").andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("CURRENT_PASSWORD_MISMATCH"));
        mvc.perform(post(CHANGE).session(admin.session).header(AUTH, "1").header("Sec-Fetch-Site", "cross-site")
            .contentType("application/json").content(passwordBody(admin.password, " next password ")))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("REQUEST_FORBIDDEN"));
        assertEquals(0L, version(admin));

        password(admin, admin.password, " next password ").andExpect(status().isNoContent());
        assertTrue(admin.session.isInvalid());
        mvc.perform(get("/api/auth/account/admin").session(otherSession)).andExpect(status().isUnauthorized());
        assertTrue(otherSession.isInvalid());
        loginRequest(admin.email, admin.password).andExpect(status().isUnauthorized());
        loginRequest(admin.email, "next password").andExpect(status().isUnauthorized());
        var next = login(admin.email, " next password ");
        mvc.perform(get(ME).session(next)).andExpect(status().isOk())
            .andExpect(jsonPath("$.memberId").value(admin.memberId.toString())).andExpect(jsonPath("$.role").value("ADMIN"));
        assertEquals(1L, version(admin));
    }

    @Test
    void repeatedPasswordFailuresAreLimitedAndConcurrentChangesOnlyCommitOnce() throws Exception {
        var rateLimited = account("USER");
        for (int i = 0; i < 5; i++) {
            password(rateLimited, "incorrect value", "new password").andExpect(status().isForbidden());
        }
        password(rateLimited, rateLimited.password, "new password").andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.code").value("PASSWORD_CHANGE_RATE_LIMITED"))
            .andExpect(header().string("Retry-After", "300"));
        assertEquals(0L, version(rateLimited));

        var a = account("USER");
        var b = new Account(a.memberId, a.email, a.password, login(a.email, a.password));
        int[] statuses = simultaneously(
            () -> password(a, a.password, "new password one").andReturn().getResponse().getStatus(),
            () -> password(b, b.password, "new password two").andReturn().getResponse().getStatus());
        assertEquals(1, java.util.Arrays.stream(statuses).filter(s -> s == 204).count());
        assertTrue(java.util.Arrays.stream(statuses).allMatch(s -> s == 204 || s == 409 || s == 401));
        assertEquals(1L, version(a));
        loginRequest(a.email, statuses[0] == 204 ? "new password one" : "new password two").andExpect(status().isOk());
        loginRequest(a.email, statuses[0] == 204 ? "new password two" : "new password one").andExpect(status().isUnauthorized());
    }

    @Test
    void loginSnapshotTakenBeforePasswordChangeCannotInheritTheNewVersion() throws Exception {
        var member = account("USER");
        var snapshot = auth.login(member.email, member.password);
        password(member, member.password, "new password").andExpect(status().isNoContent());

        var pending = new org.springframework.mock.web.MockHttpServletRequest();
        current.establish(pending, snapshot);
        assertThrows(MemberAuthService.AuthFailure.class, () -> current.require(pending));
        assertEquals(1L, auth.login(member.email, "new password").credentialVersion());
    }

    @Test
    void studioRejectsRevokedLoginBeforeCheckingJobEvenWithAnExistingSession() throws Exception {
        var member = account("USER");
        var outdated = login(member.email, member.password);
        password(member, member.password, "new password").andExpect(status().isNoContent());
        mvc.perform(get("/api/studio/model-analyses/" + UUID.randomUUID() + "/status").session(outdated))
            .andExpect(status().isUnauthorized());
        assertTrue(outdated.isInvalid());
        mvc.perform(get("/api/studio/models")).andExpect(status().isOk());
    }

    private Account account(String role) throws Exception {
        String email = UUID.randomUUID() + "@example.invalid";
        String password = UUID.randomUUID().toString();
        String payload = JSON.writeValueAsString(java.util.Map.of("email", email, "password", password));
        var created = mvc.perform(post("/api/auth/signup").header(AUTH, "1").contentType("application/json").content(payload))
            .andExpect(status().isCreated()).andReturn();
        UUID id = UUID.fromString(JSON.readTree(created.getResponse().getContentAsString()).get("memberId").asText());
        db.update("UPDATE members SET role = ? WHERE member_id = ?", role, id);
        return new Account(id, email, password, login(email, password));
    }

    private MockHttpSession login(String email, String password) throws Exception {
        return (MockHttpSession) loginRequest(email, password).andExpect(status().isOk())
            .andReturn().getRequest().getSession(false);
    }

    private ResultActions loginRequest(String email, String password) throws Exception {
        String body = JSON.writeValueAsString(java.util.Map.of("email", email, "password", password));
        return mvc.perform(post("/api/auth/login").header(AUTH, "1").contentType("application/json").content(body));
    }

    private ResultActions nickname(Account member, String name) throws Exception {
        return mvc.perform(patch(ME + "/profile").session(member.session).header(AUTH, "1")
            .contentType("application/json").content(JSON.writeValueAsString(java.util.Map.of("nickname", name))));
    }

    private ResultActions imageUpload(Account member, String mime, byte[] bytes) throws Exception {
        return mvc.perform(multipart(HttpMethod.PUT, IMAGE)
            .file(new MockMultipartFile("image", "../../unused", mime, bytes)).session(member.session).header(AUTH, "1"));
    }

    private ResultActions password(Account member, String old, String next) throws Exception {
        return mvc.perform(post(CHANGE).session(member.session).header(AUTH, "1")
            .contentType("application/json").content(passwordBody(old, next)));
    }

    private String passwordBody(String old, String next) {
        return JSON.writeValueAsString(java.util.Map.of("currentPassword", old, "newPassword", next));
    }

    private String key(Account member) {
        return db.queryForObject("SELECT profile_image_key FROM members WHERE member_id = ?", String.class, member.memberId);
    }

    private long version(Account member) {
        return db.queryForObject("SELECT credential_version FROM members WHERE member_id = ?", Long.class, member.memberId);
    }

    private Set<String> imageFiles() throws Exception {
        try (var files = Files.list(IMAGE_ROOT)) {
            return files.map(path -> path.getFileName().toString()).collect(Collectors.toSet());
        }
    }

    private static byte[] pixels(String format, Color color, int width, int height) throws Exception {
        var image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        var graphics = image.createGraphics();
        try {
            graphics.setColor(color);
            graphics.fillRect(0, 0, width, height);
        } finally {
            graphics.dispose();
        }
        var bytes = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(image, format, bytes));
        return bytes.toByteArray();
    }

    private int[] simultaneously(Callable<Integer> first, Callable<Integer> second) throws Exception {
        var start = new CyclicBarrier(2);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var a = pool.submit(() -> { start.await(5, TimeUnit.SECONDS); return first.call(); });
            var b = pool.submit(() -> { start.await(5, TimeUnit.SECONDS); return second.call(); });
            return new int[] {a.get(30, TimeUnit.SECONDS), b.get(30, TimeUnit.SECONDS)};
        } finally {
            pool.shutdownNow();
        }
    }
}
