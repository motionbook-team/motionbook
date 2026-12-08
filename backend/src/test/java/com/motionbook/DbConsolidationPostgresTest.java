package com.motionbook;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

@EnabledIfSystemProperty(named="motionbook.consolidation.pg.test", matches="true")
class DbConsolidationPostgresTest {
    @Test
    void freshV14HasExactlyFourteenTablesAndPreservesResults() {
        String url=System.getProperty("motionbook.consolidation.pg.url");
        assertEquals("jdbc:postgresql://127.0.0.1:55664/motionbook_db_v14_validation_20261208",url);
        var ds=new DriverManagerDataSource(url,System.getenv("MOTIONBOOK_DB_USER"),System.getenv("MOTIONBOOK_DB_PASSWORD"));
        var db=new JdbcTemplate(ds);
        assertEquals("motionbook_db_v14_validation_20261208",db.queryForObject("SELECT current_database()",String.class));
        var flyway=Flyway.configure().dataSource(ds).locations("classpath:db/migration").load();
        assertEquals(14,flyway.migrate().migrationsExecuted);
        flyway.validate();
        assertEquals(0,flyway.migrate().migrationsExecuted);
        assertEquals(14,db.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE success",Integer.class));

        UUID upload=UUID.randomUUID(), model=UUID.randomUUID(), plank=UUID.randomUUID(), fresh=UUID.randomUUID();
        db.update("INSERT INTO user_video_uploads(upload_id,exercise_id,original_file_name,duration_seconds) VALUES (?,'PLANK','fixture.mp4',10)",upload);
        db.update("INSERT INTO analysis_jobs(analysis_id,upload_id,status,analysis_mode) VALUES (?,?,'COMPLETED','MODEL_INFERENCE'),(?,?,'COMPLETED','PRECISION'),(?,?,'COMPLETED','MODEL_INFERENCE')",model,upload,plank,upload,fresh,upload);
        db.update("""
            UPDATE analysis_jobs SET result_exercise_id='PLANK',result_feedback_json='[]',
              result_result_kind='MODEL_INFERENCE',result_algorithm_version='test-v1',result_result_schema_version=1,
              result_model_family='XGBOOST',result_model_version='test-v1',result_feature_schema='pose-summary-v1',
              result_predicted_label='GOOD',result_confidence=0.8,result_pose_quality=0.9,
              result_artifacts_json='[]',result_created_at=now() WHERE analysis_id=?
            """,model);
        var mapper=JsonMapper.builder().build();
        db.update("""
            UPDATE analysis_jobs SET result_exercise_id='PLANK',result_feedback_json='[]',
              result_result_kind='OBSERVATION',result_algorithm_version='plank-fixture',result_result_schema_version=1,
              result_plank_details_json=CAST(? AS jsonb),result_artifacts_json=CAST(? AS jsonb),result_created_at=now()
            WHERE analysis_id=?
            """, mapper.writeValueAsString(Map.of("observationStatus","SUPPORTED_SET_CANDIDATES")),
            mapper.writeValueAsString(List.of(Map.of("key","SETS","mediaType","text/csv","sizeBytes",128,"sha256","a".repeat(64)))),plank);
        assertEquals(14,db.queryForObject("SELECT max(version::int) FROM flyway_schema_history WHERE success",Integer.class));

        var config=new AnalysisResultFallbackConfiguration();
        var reader=config.analysisResultReader(db,mapper);
        assertEquals("XGBOOST",reader.find(model).get("modelFamily"));
        assertEquals("test-v1",reader.find(model).get("modelVersion"));
        assertEquals("OBSERVATION",reader.find(plank).get("resultKind"));
        assertNull(reader.find(plank).get("score"));
        assertEquals("SUPPORTED_SET_CANDIDATES",((Map<?,?>)reader.find(plank).get("plankDetails")).get("observationStatus"));

        db.update("""
            UPDATE analysis_jobs SET result_exercise_id='PLANK', result_model_family='XGBOOST',
                result_model_version='test-v2', result_feature_schema='pose-summary-v1',
                result_predicted_label='GOOD', result_confidence=0.7, result_pose_quality=0.9,
                result_feedback_json='[\"new\"]', result_result_kind='MODEL_INFERENCE',
                result_result_schema_version=1, result_algorithm_version='test-v2',
                result_created_at=now(), result_artifacts_json='[]'
            WHERE analysis_id=?
            """,fresh);
        assertEquals("test-v2",reader.find(fresh).get("modelVersion"));
        assertEquals(0.7,reader.find(fresh).get("confidence"));
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->db.update(
            "UPDATE analysis_jobs SET result_confidence=2 WHERE analysis_id=?",fresh));

        assertEquals(14,db.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name<>'flyway_schema_history'",Integer.class));
        assertEquals(0,db.queryForObject("""
            SELECT count(*) FROM information_schema.views WHERE table_schema='public'
              AND table_name IN ('expert_public_profiles','expert_qualifications',
                'motionbook_analysis_results','motionbook_model_results','reference_classifications',
                'reference_comments','reference_likes','reference_motion_embeddings',
                'reference_reviews','video_package_items','video_packages')
            """,Integer.class));
        assertEquals(0,db.queryForObject("""
            SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname='public' AND p.proname LIKE '%_merged'
            """,Integer.class));
        db.update("DELETE FROM analysis_jobs WHERE analysis_id IN (?,?,?)",model,plank,fresh);
        assertEquals(0,db.queryForObject("SELECT count(*) FROM analysis_jobs WHERE analysis_id IN (?,?,?)",Integer.class,model,plank,fresh));
        db.update("DELETE FROM user_video_uploads WHERE upload_id=?",upload);
    }
}
