package com.motionbook.auth;

import static org.junit.jupiter.api.Assertions.*;

import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

/** Runs against PostgreSQL when its test JDBC URL is supplied. */
@EnabledIfSystemProperty(named = "auth.test.jdbcUrl", matches = "jdbc:postgresql:.*")
class MemberMigrationTest {
    private SingleConnectionDataSource source;
    private JdbcTemplate jdbc;
    private String schema;

    @BeforeEach
    void setup() throws Exception {
        source = new SingleConnectionDataSource(
            System.getProperty("auth.test.jdbcUrl"),
            System.getProperty("auth.test.username"),
            System.getProperty("auth.test.password"), true
        );
        jdbc = new JdbcTemplate(source);
        schema = "member_migration_" + UUID.randomUUID().toString().replace("-", "");
        jdbc.execute("CREATE SCHEMA \"" + schema + "\"");
        source.getConnection().setSchema(schema);
    }

    @AfterEach
    void cleanup() {
        try {
            if (schema != null) jdbc.execute("DROP SCHEMA \"" + schema + "\" CASCADE");
        } finally {
            if (source != null) source.destroy();
        }
    }

    private Flyway flyway(String target) {
        return Flyway.configure().dataSource(source)
            .locations("classpath:db/migration")
            .schemas(schema).defaultSchema(schema)
            .target(MigrationVersion.fromVersion(target)).cleanDisabled(true).load();
    }

    @Test
    void createsFreshDatabaseAndDoesNotRepeatMigrations() {
        Flyway migration = flyway("1");
        assertEquals(1, migration.migrate().migrationsExecuted);
        jdbc.update("INSERT INTO members (member_id, email, password_hash) VALUES (?, ?, ?)",
            UUID.randomUUID(), "fresh@example.com", "test-hash");
        assertEquals("USER", jdbc.queryForObject("SELECT role FROM members", String.class));
        assertEquals(0, migration.migrate().migrationsExecuted);
        migration.validate();
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM members", Integer.class));
    }

    @Test
    void migratesMemberAndReferenceThroughV14WithoutChangingExistingReferences() {
        flyway("6").migrate();
        UUID reference = UUID.randomUUID();
        UUID developmentUser = UUID.randomUUID();
        jdbc.update("INSERT INTO members(member_id,email,password_hash) VALUES (?,?,'fixture')",developmentUser,"retained@example.invalid");
        jdbc.update("""
            INSERT INTO reference_videos
                (reference_id, expert_id, exercise_id, title, original_file_name, duration_seconds)
            VALUES (?, ?, 'PLANK', 'Existing reference', 'existing.mp4', 60)
            """, reference, developmentUser);
        Flyway migration = flyway("14");
        assertEquals(8, migration.migrate().migrationsExecuted);
        migration.validate();
        assertEquals(developmentUser, jdbc.queryForObject(
            "SELECT expert_id FROM reference_videos WHERE reference_id = ?", UUID.class, reference));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM members WHERE member_id=?",Integer.class,developmentUser));
        assertEquals(14, jdbc.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE success",Integer.class));
        assertEquals(0,migration.migrate().migrationsExecuted);
    }
}
