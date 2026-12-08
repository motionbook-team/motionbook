package com.motionbook;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.junit.jupiter.api.Assertions.*;

class AnalysisHistoryRepositoryTest {
    JdbcTemplate db;
    @BeforeEach void setup() {
        var source = new JdbcDataSource();
        source.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=PostgreSQL;DB_CLOSE_DELAY=-1");
        db = new JdbcTemplate(source);
        db.execute("CREATE TABLE user_video_uploads(upload_id UUID PRIMARY KEY, exercise_id VARCHAR(32), original_file_name TEXT, duration_seconds DOUBLE PRECISION)");
        db.execute("""
            CREATE TABLE analysis_jobs(
            analysis_id UUID PRIMARY KEY, reference_id UUID, upload_id UUID, user_id UUID,
            analysis_mode VARCHAR(24), status VARCHAR(24), created_at TIMESTAMP WITH TIME ZONE,
            finished_at TIMESTAMP WITH TIME ZONE, result_exercise_id VARCHAR(32),
            result_score DOUBLE PRECISION, result_feedback_json TEXT,
            result_result_kind VARCHAR(16), result_result_schema_version INTEGER,
            result_algorithm_version VARCHAR(160), result_created_at TIMESTAMP WITH TIME ZONE,
            result_artifacts_json VARCHAR, result_squat_details_json TEXT,
            result_plank_details_json VARCHAR, result_model_family VARCHAR(24),
            result_model_version VARCHAR(100), result_feature_schema VARCHAR(80),
            result_predicted_label VARCHAR(64), result_confidence DOUBLE PRECISION,
            result_pose_quality DOUBLE PRECISION)""");
    }
    static void insert(JdbcTemplate db, UUID id, UUID owner, String mode, String status, String exercise, Instant created, Double score) {
        UUID upload = UUID.randomUUID();
        db.update("INSERT INTO user_video_uploads(upload_id,exercise_id,original_file_name,duration_seconds) VALUES(?,?,?,?)", upload, exercise, "history-contract-fixture.mp4", 10);
        db.update("INSERT INTO analysis_jobs(analysis_id,upload_id,user_id,analysis_mode,status,created_at,finished_at) VALUES(?,?,?,?,?,?,?)", id, upload, owner, mode, status, Timestamp.from(created), "COMPLETED".equals(status) ? Timestamp.from(created.plusSeconds(20)) : null);
        if (score != null) db.update("""
            UPDATE analysis_jobs SET result_exercise_id=?, result_score=?, result_feedback_json=?,
                result_result_kind='SCORED', result_result_schema_version=1,
                result_algorithm_version='legacy-scored-v1', result_created_at=now(),
                result_artifacts_json='[]' WHERE analysis_id=?
            """, exercise, score, "[\"fixture feedback\"]", id);
    }
    static void verifyOwnershipAndStatuses(JdbcTemplate db) {
        UUID owner=UUID.randomUUID(), other=UUID.randomUUID();
        Instant created=Instant.parse("2026-11-20T12:00:00Z");
        String[] statuses={"QUEUED","EXTRACTING","COMPARING","COMPLETED","FAILED","NOT_COMPARABLE"};
        for (int i=0;i<statuses.length;i++) insert(db,UUID.randomUUID(),owner,i%2==0?"COMMON_COMPARISON":"PRECISION",statuses[i],i==0?null:"SQUAT",created.plusSeconds(i),i==3?83.7797955:null);
        insert(db,UUID.randomUUID(),other,"PRECISION","COMPLETED","PUSHUP",created,99.0);
        insert(db,UUID.randomUUID(),null,"COMMON_COMPARISON","COMPLETED","PLANK",created,88.0);
        insert(db,UUID.randomUUID(),owner,"MODEL_INFERENCE","COMPLETED","SQUAT",created,null);
        var repository=new AnalysisHistoryRepository(db);
        var result=repository.mine(owner,0,20);
        assertEquals(6,result.items().size());
        assertEquals(Set.of("QUEUED","EXTRACTING","COMPARING","COMPLETED","FAILED","NOT_COMPARABLE"),result.items().stream().map(AnalysisHistoryResponse.Item::status).collect(Collectors.toSet()));
        assertEquals(Set.of("COMMON_COMPARISON","PRECISION"),result.items().stream().map(AnalysisHistoryResponse.Item::analysisMode).collect(Collectors.toSet()));
        var completed=result.items().stream().filter(item->item.status().equals("COMPLETED")).findFirst().orElseThrow();
        assertEquals(83.7797955,completed.score());
        assertNotNull(completed.finishedAt());
        assertTrue(result.items().stream().filter(item->!item.status().equals("COMPLETED")).allMatch(item->item.score()==null && item.finishedAt()==null));
        assertTrue(result.items().stream().anyMatch(item->item.exerciseId()==null));
        assertEquals(1,repository.mine(other,0,20).items().size());
        assertTrue(repository.mine(UUID.randomUUID(),0,20).items().isEmpty());
        // No purchase table is needed: listing is independent of current entitlements/refunds.
    }
    static void verifyPagination(JdbcTemplate db) {
        UUID owner=UUID.randomUUID();
        Instant time=Instant.parse("2026-11-20T12:00:00Z");
        UUID low=UUID.fromString("00000000-0000-4000-8000-000000000001"), high=UUID.fromString("00000000-0000-4000-8000-000000000002"), newest=UUID.randomUUID();
        insert(db,low,owner,"PRECISION","FAILED","PUSHUP",time,null);
        insert(db,high,owner,"COMMON_COMPARISON","QUEUED","PLANK",time,null);
        insert(db,newest,owner,"PRECISION","COMPLETED","SQUAT",time.plusSeconds(1),null);
        var repository=new AnalysisHistoryRepository(db);
        var first=repository.mine(owner,0,2);
        assertEquals(java.util.List.of(newest,high),first.items().stream().map(AnalysisHistoryResponse.Item::analysisId).toList());
        assertTrue(first.hasMore());
        assertEquals(java.util.List.of(low),repository.mine(owner,1,2).items().stream().map(AnalysisHistoryResponse.Item::analysisId).toList());
        assertFalse(repository.mine(owner,1,2).hasMore());
        assertTrue(repository.mine(owner,2,2).items().isEmpty());
    }
    @Test void observationHistoryKeepsNullScoreAndObservationKind() {
        UUID owner = UUID.randomUUID();
        UUID upload = UUID.randomUUID();
        UUID analysis = UUID.randomUUID();
        Instant created = Instant.parse("2026-11-29T12:00:00Z");
        db.update(
            "INSERT INTO user_video_uploads(upload_id,exercise_id,original_file_name,duration_seconds) VALUES(?,?,?,?)",
            upload, "PLANK", "plank-history.mp4", 12
        );
        db.update("""
            INSERT INTO analysis_jobs(analysis_id,upload_id,user_id,analysis_mode,status,created_at,finished_at)
            VALUES(?,?,?,'PRECISION','COMPLETED',?,?)
            """, analysis, upload, owner, Timestamp.from(created), Timestamp.from(created.plusSeconds(30)));
        db.update("""
            UPDATE analysis_jobs SET result_exercise_id='PLANK', result_score=NULL,
                result_feedback_json='[]', result_result_kind='OBSERVATION',
                result_result_schema_version=1, result_algorithm_version='plank-research-v1',
                result_plank_details_json='{}', result_created_at=now(), result_artifacts_json='[]'
            WHERE analysis_id=?
            """, analysis);

        var item = new AnalysisHistoryRepository(db).mine(owner, 0, 10).items().get(0);

        assertEquals(analysis, item.analysisId());
        assertEquals("PLANK", item.exerciseId());
        assertNull(item.score());
        assertEquals("OBSERVATION", item.resultKind());
    }

    @Test void legacySquatCommonHistoryPreservesReferenceAndMode() {
        UUID owner = UUID.randomUUID(), other = UUID.randomUUID();
        UUID legacy = UUID.randomUUID(), reference = UUID.randomUUID();
        Instant time = Instant.parse("2026-11-20T12:00:00Z");
        insert(db, legacy, owner, "COMMON_COMPARISON", "COMPLETED", "SQUAT", time, 72.0);
        db.update("UPDATE analysis_jobs SET reference_id = ? WHERE analysis_id = ?", reference, legacy);
        insert(db, UUID.randomUUID(), other, "COMMON_COMPARISON", "COMPLETED", "SQUAT", time, 99.0);
        var repository = new AnalysisHistoryRepository(db);
        var item = repository.mine(owner, 0, 10).items().get(0);
        assertEquals(1, repository.mine(owner, 0, 10).items().size());
        assertEquals(legacy, item.analysisId());
        assertEquals("SQUAT", item.exerciseId());
        assertEquals("COMMON_COMPARISON", item.analysisMode());
        assertEquals(72.0, item.score());
        assertEquals(reference, item.referenceId());
        assertTrue(repository.mine(other, 0, 10).items().stream().noneMatch(row -> legacy.equals(row.analysisId())));
        insert(db, UUID.randomUUID(), owner, "PRECISION", "COMPLETED", "SQUAT", time.plusSeconds(1), 83.0);
        assertNull(repository.mine(owner, 0, 10).items().get(0).referenceId());
    }

    @Test void onlyOwnFormalRecordsIncludeAllStatesAndNullableFields() { verifyOwnershipAndStatuses(db); }
    @Test void newestFirstAndStablePagesIncludeJobsWithoutResults() { verifyPagination(db); }
    @Test void invalidPageAndMissingServerMemberAreRejected() {
        var repository=new AnalysisHistoryRepository(db);
        for (int[] input:new int[][]{{-1,20},{0,0},{0,51}}) assertEquals(400,assertThrows(ApiException.class,()->repository.mine(UUID.randomUUID(),input[0],input[1])).status.value());
        assertThrows(IllegalArgumentException.class,()->repository.mine(null,0,20));
    }
}
