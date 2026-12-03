package com.motionbook.auth;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class MemberAccessTest {
    private SingleConnectionDataSource source;
    private JdbcTemplate db;
    private String schema;
    private MockMvc mvc;
    private ExpertActivityAccess expertAccess;
    private UUID userId;
    private UUID expertId;
    private UUID adminId;

    @BeforeEach
    void setup() throws Exception {
        source = new SingleConnectionDataSource(
            System.getProperty("auth.test.jdbcUrl", "jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=PostgreSQL"),
            System.getProperty("auth.test.username", "sa"),
            System.getProperty("auth.test.password", ""), true);
        db = new JdbcTemplate(source);
        schema = "member_access_" + UUID.randomUUID().toString().replace("-", "");
        db.execute("CREATE SCHEMA \"" + schema + "\"");
        source.getConnection().setSchema(schema);
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V5__create_members.sql"),
            new ClassPathResource("db/migration/V17__add_member_profile_and_credential_version.sql")).execute(source);
        // Minimal qualification fixture for this portable test. PostgreSQL tests apply the full V16.
        db.execute("CREATE TABLE expert_qualifications (member_id UUID PRIMARY KEY, status VARCHAR(16) NOT NULL)");
        var repository = new MemberRepository(db);
        userId = repository.create("user@example.com", "private-test-hash").memberId();
        expertId = repository.create("expert@example.com", "private-test-hash").memberId();
        adminId = repository.create("admin@example.com", "private-test-hash").memberId();
        // Test fixtures only. There is no production role mutation endpoint.
        db.update("UPDATE members SET role = 'EXPERT' WHERE member_id = ?", expertId);
        db.update("UPDATE members SET role = 'ADMIN' WHERE member_id = ?", adminId);
        var service = new MemberAuthService(repository);
        var current = new CurrentMember(service);
        expertAccess = new ExpertActivityAccess(current, db);
        mvc = MockMvcBuilders.standaloneSetup(
            new MemberAuthController(service, current, expertAccess),
            new AdminMemberController(current, new AdminMemberRepository(db)))
            .setControllerAdvice(new MemberAuthErrorHandler()).build();
    }

    @AfterEach
    void cleanup() {
        try {
            if (schema != null) db.execute("DROP SCHEMA \"" + schema + "\" CASCADE");
        } finally {
            if (source != null) source.destroy();
        }
    }

    private MockHttpSession session(UUID memberId) {
        var session = new MockHttpSession();
        session.setAttribute(CurrentMember.SESSION_MEMBER_ID, memberId);
        session.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 0L);
        return session;
    }

    @Test
    void anonymousRequestsCannotReadPrivateAccountsOrMembers() throws Exception {
        for (String path : new String[] {"/api/auth/me", "/api/auth/account/expert",
            "/api/auth/account/admin", "/api/admin/members", "/api/admin/members/" + userId}) {
            var result = mvc.perform(get(path)).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("로그인이 필요합니다."))
                .andExpect(header().string("Cache-Control", "no-store")).andReturn();
            assertNull(result.getRequest().getSession(false));
        }
    }

    @Test
    void ordinaryMemberCannotSpoofAdministratorThroughParametersOrSessionRole() throws Exception {
        var user = session(userId);
        user.setAttribute("role", "ADMIN");
        mvc.perform(get("/api/admin/members").session(user).param("memberId", adminId.toString())
            .param("role", "ADMIN")).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/members/" + adminId).session(user)).andExpect(status().isForbidden());
        mvc.perform(get("/api/auth/account/expert").session(user)).andExpect(status().isForbidden());
        mvc.perform(get("/api/auth/me").session(user).param("memberId", adminId.toString()))
            .andExpect(status().isOk()).andExpect(jsonPath("$.memberId").value(userId.toString()))
            .andExpect(jsonPath("$.role").value("USER"));
    }

    @Test
    void expertAccountRequiresActiveQualificationExceptForAdmin() throws Exception {
        for (UUID id : new UUID[] {userId, expertId}) {
            var account = session(id);
            mvc.perform(get("/api/auth/account/expert").session(account))
                .andExpect(status().isForbidden());
            db.update("INSERT INTO expert_qualifications(member_id, status) VALUES (?, 'ACTIVE')", id);
            mvc.perform(get("/api/auth/account/expert").session(account))
                .andExpect(status().isOk()).andExpect(jsonPath("$.memberId").value(id.toString()))
                .andExpect(jsonPath("$.passwordHash").doesNotExist());
            db.update("UPDATE expert_qualifications SET status = 'REVOKED' WHERE member_id = ?", id);
            mvc.perform(get("/api/auth/account/expert").session(account))
                .andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/auth/account/expert").session(session(adminId))).andExpect(status().isOk());
        mvc.perform(get("/api/admin/members").session(session(expertId))).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/members").session(session(adminId))).andExpect(status().isOk());
    }

    @Test
    void qualificationLookupChecksTheGivenMemberWithoutARequest() {
        assertFalse(expertAccess.hasActiveQualification(expertId));
        db.update("INSERT INTO expert_qualifications(member_id, status) VALUES (?, 'ACTIVE')", expertId);
        assertTrue(expertAccess.hasActiveQualification(expertId));
        assertFalse(expertAccess.hasActiveQualification(userId));
        db.update("UPDATE expert_qualifications SET status = 'REVOKED' WHERE member_id = ?", expertId);
        assertFalse(expertAccess.hasActiveQualification(expertId));
    }

    @Test
    void qualificationLookupFailureDoesNotGrantExpertAccessOrAffectAdminAccess() throws Exception {
        db.execute("DROP TABLE expert_qualifications");
        assertThrows(org.springframework.dao.DataAccessException.class,
            () -> expertAccess.hasActiveQualification(expertId));
        for (UUID id : new UUID[] {userId, expertId}) {
            mvc.perform(get("/api/auth/account/expert").session(session(id)))
                .andExpect(status().isServiceUnavailable());
        }
        mvc.perform(get("/api/auth/account/expert").session(session(adminId))).andExpect(status().isOk());
        mvc.perform(get("/api/auth/account/admin").session(session(adminId)))
            .andExpect(status().isOk());
    }

    @Test
    void administratorCanListFilterPageAndReadMembersWithoutPasswordHashes() throws Exception {
        var admin = session(adminId);
        mvc.perform(get("/api/auth/account/admin").session(admin)).andExpect(status().isOk());
        mvc.perform(get("/api/admin/members").session(admin).param("size", "2"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(3))
            .andExpect(jsonPath("$.items.length()").value(2))
            .andExpect(jsonPath("$.items[0].createdAt").isNotEmpty())
            .andExpect(jsonPath("$.items[0].passwordHash").doesNotExist());
        mvc.perform(get("/api/admin/members").session(admin).param("size", "2").param("page", "1"))
            .andExpect(jsonPath("$.items.length()").value(1));
        mvc.perform(get("/api/admin/members").session(admin).param("q", "  EXPERT@  ")
            .param("role", "expert")).andExpect(status().isOk())
            .andExpect(jsonPath("$.total").value(1))
            .andExpect(jsonPath("$.items[0].memberId").value(expertId.toString()));
        mvc.perform(get("/api/admin/members/" + userId).session(admin))
            .andExpect(status().isOk()).andExpect(jsonPath("$.email").value("user@example.com"))
            .andExpect(jsonPath("$.passwordHash").doesNotExist());
    }

    @Test
    void searchesTreatSqlWildcardsAsLiteralCharacters() throws Exception {
        new MemberRepository(db).create("percent%_!@example.com", "private-test-hash");
        mvc.perform(get("/api/admin/members").session(session(adminId)).param("q", "%_!"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(1))
            .andExpect(jsonPath("$.items[0].email").value("percent%_!@example.com"));
    }

    @Test
    void rejectsInvalidQueriesAndUnknownMemberIds() throws Exception {
        var admin = session(adminId);
        for (String query : new String[] {"page=-1", "size=0", "size=51", "role=OWNER", "page=oops"}) {
            mvc.perform(get("/api/admin/members?" + query).session(admin))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").isNotEmpty());
        }
        mvc.perform(get("/api/admin/members/not-a-uuid").session(admin)).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/members/" + UUID.randomUUID()).session(admin))
            .andExpect(status().isNotFound());
    }

    @Test
    void databaseRoleChangesTakeEffectOnExistingSession() throws Exception {
        var admin = session(adminId);
        mvc.perform(get("/api/admin/members").session(admin)).andExpect(status().isOk());
        db.update("UPDATE members SET role = 'USER' WHERE member_id = ?", adminId);
        mvc.perform(get("/api/admin/members").session(admin)).andExpect(status().isForbidden());
        mvc.perform(get("/api/auth/me").session(admin))
            .andExpect(status().isOk()).andExpect(jsonPath("$.role").value("USER"));
    }

    @Test
    void malformedAndDeletedMemberSessionsAreRejected() throws Exception {
        var malformed = new MockHttpSession();
        malformed.setAttribute(CurrentMember.SESSION_MEMBER_ID, adminId.toString());
        mvc.perform(get("/api/auth/me").session(malformed)).andExpect(status().isUnauthorized());
        assertTrue(malformed.isInvalid());
        var deleted = session(userId);
        db.update("DELETE FROM members WHERE member_id = ?", userId);
        mvc.perform(get("/api/auth/me").session(deleted)).andExpect(status().isUnauthorized());
        assertTrue(deleted.isInvalid());
    }

    @Test
    void twoSessionsRemainIndependentWhenOneLogsOut() throws Exception {
        var user = session(userId);
        var expert = session(expertId);
        mvc.perform(post("/api/auth/logout").session(user).header("X-MotionBook-Auth", "1"))
            .andExpect(status().isNoContent());
        assertTrue(user.isInvalid());
        mvc.perform(get("/api/auth/me").session(expert))
            .andExpect(status().isOk()).andExpect(jsonPath("$.memberId").value(expertId.toString()));
    }
}
