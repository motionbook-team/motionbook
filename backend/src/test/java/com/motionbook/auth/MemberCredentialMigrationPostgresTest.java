package com.motionbook.auth;

import static org.junit.jupiter.api.Assertions.*;

import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

@EnabledIfEnvironmentVariable(named = "MOTIONBOOK_MEMBER_PROFILE_PG_TEST", matches = "true")
class MemberCredentialMigrationPostgresTest {
    private static final String DATABASE = "motionbook_member_profile_upgrade_test";

    @Test
    void upgradesV16PreservingMemberIdentityRolePasswordAndCreationTime() {
        String url = System.getenv("MOTIONBOOK_MEMBER_PROFILE_UPGRADE_URL");
        assertNotNull(url);
        assertTrue(url.matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/" + DATABASE));

        var source = new DriverManagerDataSource(url, System.getenv("MOTIONBOOK_DB_USER"),
            System.getenv("MOTIONBOOK_DB_PASSWORD"));
        var db = new JdbcTemplate(source);
        assertEquals(DATABASE, db.queryForObject("SELECT current_database()", String.class));
        var v16 = flyway(source, "16");
        assertEquals(16, v16.migrate().migrationsExecuted);

        UUID id = UUID.randomUUID();
        var auth = new MemberAuthService(new MemberRepository(db));
        // This fixture is inserted before V17, using only the V16 column set.
        db.update("INSERT INTO members (member_id, email, password_hash, role) VALUES (?, ?, ?, ?)",
            id, "retained@example.invalid", "{pbkdf2}V16-fixture", "EXPERT");
        var before = db.queryForMap(
            "SELECT member_id, email, password_hash, role, created_at FROM members WHERE member_id = ?", id);

        var v17 = flyway(source, "17");
        assertEquals(1, v17.migrate().migrationsExecuted);
        assertEquals(before, db.queryForMap(
            "SELECT member_id, email, password_hash, role, created_at FROM members WHERE member_id = ?", id));
        var after = auth.current(id);
        assertEquals("EXPERT", after.role());
        assertEquals(0L, after.credentialVersion());
        assertNull(after.nickname());
        assertNull(after.profileImageUrl());
        assertEquals(0, v17.migrate().migrationsExecuted);
        v17.validate();
    }

    private Flyway flyway(DriverManagerDataSource source, String target) {
        return Flyway.configure().dataSource(source).locations("classpath:db/migration")
            .target(MigrationVersion.fromVersion(target)).cleanDisabled(true).load();
    }
}
