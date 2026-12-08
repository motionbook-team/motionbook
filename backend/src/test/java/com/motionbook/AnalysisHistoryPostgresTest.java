package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.MemberAuthService;
import com.motionbook.auth.MemberRepository;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.flywaydb.core.Flyway;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@EnabledIfEnvironmentVariable(named="MOTIONBOOK_HISTORY_PG_TEST",matches="true")
class AnalysisHistoryPostgresTest {
    Connection connection;
    JdbcTemplate db;
    @BeforeEach void connect() throws Exception {
        String url=System.getenv("MOTIONBOOK_HISTORY_TEST_URL");
        assertNotNull(url);
        assertTrue(url.matches("jdbc:postgresql://127\\.0\\.0\\.1:[0-9]+/motionbook_history_list_test"));
        var source = new DriverManagerDataSource(url,System.getenv("MOTIONBOOK_HISTORY_TEST_USER"),System.getenv("MOTIONBOOK_HISTORY_TEST_PASSWORD"));
        Flyway.configure().dataSource(source).locations("classpath:db/migration").load().migrate();
        connection=DriverManager.getConnection(url,System.getenv("MOTIONBOOK_HISTORY_TEST_USER"),System.getenv("MOTIONBOOK_HISTORY_TEST_PASSWORD"));
        connection.setAutoCommit(false);
        db=new JdbcTemplate(new SingleConnectionDataSource(connection,true));
        assertEquals("motionbook_history_list_test",db.queryForObject("SELECT current_database()",String.class));
        assertEquals(1,db.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE version = '14' AND success",Integer.class));
    }
    @AfterEach void rollbackFixtures() throws Exception {
        if(connection!=null) {try {connection.rollback();} finally {connection.close();}}
    }
    @Test void realPostgresFiltersOwnerStudioAndAnonymousWithNullableResults() {
        AnalysisHistoryRepositoryTest.verifyOwnershipAndStatuses(db);
    }
    @Test void realPostgresPaginationRemainsNewestFirst() {
        AnalysisHistoryRepositoryTest.verifyPagination(db);
    }
    @Test void authenticatedRouteReturnsActualPostgresRowsAndRejectsGuests() throws Exception {
        UUID owner=UUID.randomUUID(),other=UUID.randomUUID(),id=UUID.randomUUID();
        for(UUID member:new UUID[]{owner,other}) db.update("INSERT INTO members(member_id,email,password_hash) VALUES(?,?,?)",member,"history-list-test-"+member+"@example.invalid","fixture-only-not-for-login");
        Instant time=Instant.parse("2026-11-20T12:00:00Z");
        AnalysisHistoryRepositoryTest.insert(db,id,owner,"PRECISION","COMPLETED","SQUAT",time,83.7797955);
        AnalysisHistoryRepositoryTest.insert(db,UUID.randomUUID(),owner,"COMMON_COMPARISON","QUEUED","PLANK",time.minusSeconds(1),null);
        AnalysisHistoryRepositoryTest.insert(db,UUID.randomUUID(),other,"COMMON_COMPARISON","COMPLETED","PLANK",time,99.0);
        AnalysisHistoryRepositoryTest.insert(db,UUID.randomUUID(),owner,"MODEL_INFERENCE","COMPLETED","SQUAT",time,null);
        UUID legacy=UUID.randomUUID();
        AnalysisHistoryRepositoryTest.insert(db,legacy,owner,"COMMON_COMPARISON","COMPLETED","SQUAT",time.minusSeconds(2),72.0);
        var members=new CurrentMember(new MemberAuthService(new MemberRepository(db)));
        var mvc=MockMvcBuilders.standaloneSetup(new AnalysisHistoryController(members,new AnalysisHistoryRepository(db))).build();
        mvc.perform(get("/api/analyses")).andExpect(status().isUnauthorized());
        var session=new MockHttpSession();session.setAttribute(CurrentMember.SESSION_MEMBER_ID,owner);
        session.setAttribute(CurrentMember.SESSION_CREDENTIAL_VERSION, 0L);
        var response=mvc.perform(get("/api/analyses").session(session).param("userId",other.toString()))
            .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
            .andExpect(jsonPath("$.items.length()").value(3)).andExpect(jsonPath("$.items[0].analysisId").value(id.toString()))
            .andExpect(jsonPath("$.items[0].score").value(83.7797955))
            .andExpect(jsonPath("$.items[2].analysisId").value(legacy.toString()))
            .andExpect(jsonPath("$.items[2].analysisMode").value("COMMON_COMPARISON"))
            .andExpect(jsonPath("$.items[2].score").value(72.0))
            .andExpect(jsonPath("$.items[1].score").isEmpty()).andExpect(jsonPath("$.items[1].finishedAt").isEmpty()).andReturn().getResponse().getContentAsString();
        mvc.perform(get("/api/analyses").session(session).param("size","51")).andExpect(status().isBadRequest());
        String responseFile=System.getenv("MOTIONBOOK_HISTORY_RESPONSE_FILE");
        if(responseFile!=null && !responseFile.isBlank()) Files.writeString(Path.of(responseFile),response);
    }
}
