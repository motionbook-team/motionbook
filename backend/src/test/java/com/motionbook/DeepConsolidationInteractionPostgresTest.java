package com.motionbook;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@EnabledIfEnvironmentVariable(named="MOTIONBOOK_DEEP_PG_TEST", matches="true")
class DeepConsolidationInteractionPostgresTest {
    @Test
    void interactionsClassificationAndVectorsUseConsolidatedStorage() throws Exception {
        String url=System.getenv("MOTIONBOOK_DEEP_PG_URL");
        assertEquals("jdbc:postgresql://127.0.0.1:55663/motionbook_result_test",url);
        var db=new JdbcTemplate(new DriverManagerDataSource(url,System.getenv("MOTIONBOOK_DB_USER"),System.getenv("MOTIONBOOK_DB_PASSWORD")));
        assertEquals("motionbook_result_test",db.queryForObject("SELECT current_database()",String.class));
        UUID expert=db.queryForObject("SELECT member_id FROM expert_qualifications LIMIT 1",UUID.class);
        UUID ref=UUID.randomUUID(), other=UUID.randomUUID();
        try {
            for(UUID id:new UUID[]{ref,other}) {
                db.update("INSERT INTO reference_videos(reference_id,expert_id,title,processing_status,original_file_name,duration_seconds) VALUES (?,?,'fixture','READY','fixture.mp4',10)",id,expert);
            }
            var classification=new ReferenceClassificationService(db,new VideoCatalog(db,"unused-deep-test-data"));
            classification.register(ref,"Push-up");
            assertEquals("PENDING",classification.classification(ref).classificationStatus());
            classification.reset(ref,"Push-up changed",expert);
            assertEquals("Push-up changed",classification.classification(ref).rawExerciseName());
            assertEquals(1,classification.classification(ref).version());
            classification.register(other,"Fixture");
            UUID admin=db.queryForObject("SELECT member_id FROM members WHERE role='ADMIN' LIMIT 1",UUID.class);
            var approved=classification.classify(other,admin,new ReferenceClassificationService.Decision("PUSHUP",null,"Fixture",classification.classification(other).version()));
            assertEquals("CLASSIFIED",approved.classificationStatus());
            assertEquals("PUSHUP",db.queryForObject("SELECT exercise_id FROM reference_videos WHERE reference_id=?",String.class,other));
            assertEquals(1,db.queryForObject("SELECT count(*) FROM reference_classification_history WHERE reference_id=? AND reason='ADMIN_CLASSIFIED'",Integer.class,other));
            String vector="[1"+",0".repeat(767)+"]";
            for(UUID id:new UUID[]{ref,other}) {
                db.update("INSERT INTO reference_motion_embeddings(reference_id,embedding,embedding_model,source_kind,embedding_status) VALUES (?,CAST(? AS vector),'fixture','TEXT','READY')",id,vector);
            }
            var vectors=new ExerciseVectorService(db,JsonMapper.builder().build(),"","fixture");
            assertTrue(vectors.findClassified(ref).stream().anyMatch(x->x.referenceId().equals(other)&&x.similarity()>0.99));
            var feedback=new ReferenceFeedbackController(db,mock(ReferenceController.class));
            var request=new MockHttpServletRequest();
            feedback.review(ref,new ReferenceFeedbackController.ReviewRequest(4,"first"),request);
            feedback.review(ref,new ReferenceFeedbackController.ReviewRequest(5,"updated"),request);
            feedback.like(ref,true,request);
            feedback.like(ref,true,request);
            feedback.comment(ref,new ReferenceFeedbackController.CommentRequest("one"),request);
            feedback.comment(ref,new ReferenceFeedbackController.CommentRequest("two"),request);
            var result=feedback.list(ref,request);
            assertEquals(5.0,result.get("averageRating"));
            assertEquals(1,result.get("likes"));
            assertEquals(true,result.get("liked"));
            assertEquals(4,db.queryForObject("SELECT count(*) FROM reference_feedback WHERE reference_id=?",Integer.class,ref));
            long commentId=db.queryForObject("SELECT id FROM reference_comments WHERE reference_id=? ORDER BY id LIMIT 1",Long.class,ref);
            feedback.deleteComment(ref,commentId,request);
            feedback.like(ref,false,request);
            assertEquals(2,db.queryForObject("SELECT count(*) FROM reference_feedback WHERE reference_id=?",Integer.class,ref));
            assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->db.update("UPDATE reference_reviews SET rating=6 WHERE reference_id=?",ref));
        } finally {
            db.update("DELETE FROM reference_videos WHERE reference_id IN (?,?)",ref,other);
        }
        assertEquals(0,db.queryForObject("SELECT count(*) FROM reference_feedback WHERE reference_id=?",Integer.class,ref));
    }
}
