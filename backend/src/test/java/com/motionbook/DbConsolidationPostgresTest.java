package com.motionbook;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named="MOTIONBOOK_CONSOLIDATION_PG_TEST", matches="true")
class DbConsolidationPostgresTest {
    @Test
    void migratesPositiveModelAndObservationRowsAndKeepsContracts() {
        String url=System.getenv("MOTIONBOOK_CONSOLIDATION_PG_URL");
        assertEquals("jdbc:postgresql://127.0.0.1:55663/motionbook_opt_migration_test",url);
        var ds=new DriverManagerDataSource(url,System.getenv("MOTIONBOOK_DB_USER"),System.getenv("MOTIONBOOK_DB_PASSWORD"));
        var db=new JdbcTemplate(ds);
        assertEquals("motionbook_opt_migration_test",db.queryForObject("SELECT current_database()",String.class));
        assertEquals(27,db.queryForObject("SELECT max(version::int) FROM flyway_schema_history WHERE success",Integer.class));
        UUID upload=UUID.randomUUID(), model=UUID.randomUUID(), plank=UUID.randomUUID(), fresh=UUID.randomUUID();
        db.update("INSERT INTO user_video_uploads(upload_id,exercise_id,original_file_name,duration_seconds) VALUES (?,'PLANK','fixture.mp4',10)",upload);
        db.update("INSERT INTO analysis_jobs(analysis_id,upload_id,status,analysis_mode) VALUES (?,?,'COMPLETED','MODEL_INFERENCE'),(?,?,'COMPLETED','PRECISION'),(?,?,'COMPLETED','MODEL_INFERENCE')",model,upload,plank,upload,fresh,upload);
        db.update("INSERT INTO motionbook_model_results(analysis_id,exercise_id,model_family,model_version,feature_schema,predicted_label,confidence,pose_quality,feedback_json) VALUES (?,'PLANK','XGBOOST','test-v1','pose-summary-v1','GOOD',0.8,0.9,'[\"model\"]')",model);
        var config=new AnalysisResultFallbackConfiguration();
        var mapper=JsonMapper.builder().build();
        var store=config.fallbackAnalysisResultStorage(db,mapper);
        var reader=config.analysisResultReader(db,mapper);
        db.update("INSERT INTO motionbook_analysis_results(analysis_id,exercise_id,feedback_json,result_kind,algorithm_version,result_schema_version,plank_details_json,artifacts_json) VALUES (?,'PLANK','[\"fixture\"]','OBSERVATION','plank-fixture',1,CAST(? AS jsonb),CAST(? AS jsonb))",plank, mapper.writeValueAsString(
            Map.of("observationStatus","SUPPORTED_SET_CANDIDATES")),mapper.writeValueAsString(List.of(Map.of("key","SETS","mediaType","text/csv","sizeBytes",128,"sha256","a".repeat(64)))));
        var priorModel=reader.find(model);
        var priorPlank=reader.find(plank);
        var flyway=Flyway.configure().dataSource(ds).locations("classpath:db/migration").load();
        flyway.migrate();
        flyway.validate();
        assertEquals(37,db.queryForObject("SELECT max(version::int) FROM flyway_schema_history WHERE success",Integer.class));
        assertEquals(priorModel,reader.find(model));
        assertEquals(priorPlank,reader.find(plank));
        assertNull(reader.find(plank).get("score"));
        assertEquals("OBSERVATION",reader.find(plank).get("resultKind"));
        assertEquals(1,db.queryForObject("SELECT count(*) FROM motionbook_analysis_results WHERE analysis_id=? AND result_kind='MODEL_INFERENCE'",Integer.class,model));
        db.update("INSERT INTO motionbook_analysis_results(analysis_id,exercise_id,model_family,model_version,feature_schema,predicted_label,confidence,pose_quality,feedback_json,result_kind,algorithm_version) VALUES (?,'PLANK','XGBOOST','test-v2','pose-summary-v1','GOOD',0.7,0.9,'[\"new\"]','MODEL_INFERENCE','test-v2')",fresh);
        assertEquals("test-v2",reader.find(fresh).get("modelVersion"));
        assertEquals(0.7,reader.find(fresh).get("confidence"));
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->db.update("UPDATE motionbook_analysis_results SET confidence=2 WHERE analysis_id=?",fresh));
        assertEquals(14,db.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name<>'flyway_schema_history'",Integer.class));
        db.update("DELETE FROM analysis_jobs WHERE analysis_id IN (?,?,?)",model,plank,fresh);
        assertEquals(0,db.queryForObject("SELECT count(*) FROM motionbook_analysis_results WHERE analysis_id IN (?,?,?)",Integer.class,model,plank,fresh));
        db.update("DELETE FROM user_video_uploads WHERE upload_id=?",upload);
    }
}
