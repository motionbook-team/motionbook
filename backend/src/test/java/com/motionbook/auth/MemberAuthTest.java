package com.motionbook.auth;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class MemberAuthTest {
    private MockMvc mvc;
    private JdbcTemplate jdbc;
    private SingleConnectionDataSource source;
    private String schema;

    @BeforeEach
    void setup() {
        source = new SingleConnectionDataSource(
            System.getProperty("auth.test.jdbcUrl", "jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=PostgreSQL"),
            System.getProperty("auth.test.username", "sa"),
            System.getProperty("auth.test.password", ""), true
        );
        jdbc = new JdbcTemplate(source);
        schema = "auth_test_" + UUID.randomUUID().toString().replace("-", "");
        jdbc.execute("CREATE SCHEMA \"" + schema + "\"");
        try {
            source.getConnection().setSchema(schema);
        } catch (java.sql.SQLException error) {
            throw new IllegalStateException(error);
        }
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V5__create_members.sql"),
            new ClassPathResource("db/migration/V17__add_member_profile_and_credential_version.sql")).execute(source);
        var service = new MemberAuthService(new MemberRepository(jdbc));
        var current = new CurrentMember(service);
        mvc = MockMvcBuilders.standaloneSetup(
            new MemberAuthController(service, current, new ExpertActivityAccess(current, jdbc)))
            .setControllerAdvice(new MemberAuthErrorHandler()).build();
    }

    @AfterEach
    void cleanup() {
        if (schema != null) jdbc.execute("DROP SCHEMA \"" + schema + "\" CASCADE");
        if (source != null) source.destroy();
    }

    private void signup() throws Exception {
        mvc.perform(post("/api/auth/signup").header("X-MotionBook-Auth", "1")
            .contentType("application/json")
            .content("{\"email\":\"member@example.com\",\"password\":\"correct password\"}"))
            .andExpect(status().isCreated());
    }

    @Test
    void signupNormalizesEmailAndStoresOnlyHash() throws Exception {
        mvc.perform(post("/api/auth/signup").header("X-MotionBook-Auth", "1")
            .contentType("application/json")
            .content("{\"email\":\"  MEMBER@Example.com  \",\"password\":\"correct password\",\"role\":\"ADMIN\"}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.email").value("member@example.com"))
            .andExpect(jsonPath("$.role").value("USER"))
            .andExpect(jsonPath("$.memberId").isNotEmpty())
            .andExpect(jsonPath("$.passwordHash").doesNotExist());
        String hash = jdbc.queryForObject("SELECT password_hash FROM members", String.class);
        assertNotEquals("correct password", hash);
        assertTrue(hash.startsWith("{pbkdf2}"));
    }

    @Test
    void duplicateEmailIsRejectedByDatabase() throws Exception {
        signup();
        mvc.perform(post("/api/auth/signup").header("X-MotionBook-Auth", "1")
            .contentType("application/json")
            .content("{\"email\":\"MEMBER@example.com\",\"password\":\"different password\"}"))
            .andExpect(status().isConflict());
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM members", Integer.class));
    }

    @Test
    void loginReplacesSessionAndLogoutRevokesAccess() throws Exception {
        signup();
        var oldSession = new MockHttpSession();
        var response = mvc.perform(post("/api/auth/login").session(oldSession)
            .header("X-MotionBook-Auth", "1").contentType("application/json")
            .content("{\"email\":\"member@example.com\",\"password\":\"correct password\"}"))
            .andExpect(status().isOk()).andReturn();
        assertTrue(oldSession.isInvalid());
        var session = (MockHttpSession) response.getRequest().getSession(false);
        assertNotNull(session);
        mvc.perform(get("/api/auth/me").session(session))
            .andExpect(status().isOk()).andExpect(jsonPath("$.email").value("member@example.com"));
        mvc.perform(post("/api/auth/logout").session(session).header("X-MotionBook-Auth", "1"))
            .andExpect(status().isNoContent());
        assertTrue(session.isInvalid());
        mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/logout").header("X-MotionBook-Auth", "1"))
            .andExpect(status().isNoContent());
    }

    @Test
    void invalidCredentialsDoNotCreateSession() throws Exception {
        signup();
        var response = mvc.perform(post("/api/auth/login").header("X-MotionBook-Auth", "1")
            .contentType("application/json")
            .content("{\"email\":\"member@example.com\",\"password\":\"wrong password\"}"))
            .andExpect(status().isUnauthorized()).andReturn();
        assertNull(response.getRequest().getSession(false));
    }

    @Test
    void unsafeRequestsAndInvalidInputAreRejected() throws Exception {
        mvc.perform(post("/api/auth/signup").contentType("application/json").content("{}"))
            .andExpect(status().isForbidden());
        mvc.perform(post("/api/auth/logout").header("X-MotionBook-Auth", "1")
            .header("Sec-Fetch-Site", "cross-site")).andExpect(status().isForbidden());
        mvc.perform(post("/api/auth/signup").header("X-MotionBook-Auth", "1")
            .contentType("application/json")
            .content("{\"email\":\"invalid\",\"password\":\"short\"}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void pendingSchemaReturnsServiceUnavailable() throws Exception {
        jdbc.execute("DROP TABLE members");
        mvc.perform(post("/api/auth/signup").header("X-MotionBook-Auth", "1")
            .contentType("application/json")
            .content("{\"email\":\"member@example.com\",\"password\":\"correct password\"}"))
            .andExpect(status().isServiceUnavailable());
    }
}
