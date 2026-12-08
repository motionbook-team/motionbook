package com.motionbook;
import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
/** 인증 연결 전 개발용 사용자. 운영 배포 전에 로그인 사용자로 교체할 것. */
@RestController @RequestMapping("/api/references/{id}/feedback")
public class ReferenceFeedbackController {
 private static final UUID DEMO_USER=UUID.fromString("00000000-0000-4000-8000-000000000002");
 private final JdbcTemplate db;private final ReferenceController references;
 public ReferenceFeedbackController(JdbcTemplate db,ReferenceController references){this.db=db;this.references=references;}
 public record ReviewRequest(Integer rating,String body){}
 public record CommentRequest(String body){}
 @GetMapping public Map<String,Object> list(@PathVariable UUID id, HttpServletRequest request){
  references.get(id, request);
  var reviews=db.queryForList("SELECT rating,body,updated_at FROM reference_feedback WHERE reference_id=? AND kind='REVIEW' ORDER BY updated_at DESC",id);
  var comments=db.queryForList("SELECT comment_id AS id,body,created_at FROM reference_feedback WHERE reference_id=? AND kind='COMMENT' ORDER BY created_at DESC LIMIT 100",id);
  int likes=db.queryForObject("SELECT count(*) FROM reference_feedback WHERE reference_id=? AND kind='LIKE'",Integer.class,id);
  boolean liked=db.queryForObject("SELECT EXISTS(SELECT 1 FROM reference_feedback WHERE reference_id=? AND user_id=? AND kind='LIKE')",Boolean.class,id,DEMO_USER);
  var mine=db.queryForList("SELECT rating,body FROM reference_feedback WHERE reference_id=? AND user_id=? AND kind='REVIEW'",id,DEMO_USER);
  double average=reviews.stream().mapToInt(v->((Number)v.get("rating")).intValue()).average().orElse(0);
  return Map.of("reviews",reviews,"comments",comments,"likes",likes,"liked",liked,"averageRating",average,"myReview",mine.isEmpty()?Map.of():mine.get(0),"demoMode",true);
 }
 @PutMapping("/review") public void review(@PathVariable UUID id,@RequestBody ReviewRequest input, HttpServletRequest request){
  references.get(id, request);
  if(input.rating()==null||input.rating()<1||input.rating()>5)throw new ApiException(HttpStatus.BAD_REQUEST,"별점은 1~5점이어야 합니다.");
  db.update("INSERT INTO reference_feedback(reference_id,user_id,kind,rating,body,updated_at) VALUES(?,?,'REVIEW',?,?,now()) ON CONFLICT(reference_id,user_id,kind) WHERE kind IN ('REVIEW','LIKE') DO UPDATE SET rating=EXCLUDED.rating,body=EXCLUDED.body,updated_at=now()",id,DEMO_USER,input.rating(),clean(input.body(),1500,false));
 }
 @PostMapping("/comments") @ResponseStatus(HttpStatus.CREATED) public void comment(@PathVariable UUID id,@RequestBody CommentRequest input, HttpServletRequest request){
  references.get(id, request);db.update("INSERT INTO reference_feedback(reference_id,user_id,kind,comment_id,body,created_at) VALUES(?,?,'COMMENT',nextval('reference_comments_id_seq'),?,now())",id,DEMO_USER,clean(input.body(),1000,true));
 }
 @DeleteMapping("/comments/{commentId}") @ResponseStatus(HttpStatus.NO_CONTENT) public void deleteComment(@PathVariable UUID id,@PathVariable long commentId, HttpServletRequest request){
  references.get(id, request);if(db.update("DELETE FROM reference_feedback WHERE kind='COMMENT' AND reference_id=? AND comment_id=? AND user_id=?",id,commentId,DEMO_USER)==0)throw new ApiException(HttpStatus.NOT_FOUND,"삭제 가능한 댓글이 없습니다.");
 }
 @PutMapping("/like") public void like(@PathVariable UUID id,@RequestParam boolean liked, HttpServletRequest request){
  references.get(id, request);if(liked)db.update("INSERT INTO reference_feedback(reference_id,user_id,kind) VALUES(?,?,'LIKE') ON CONFLICT DO NOTHING",id,DEMO_USER);
  else db.update("DELETE FROM reference_feedback WHERE kind='LIKE' AND reference_id=? AND user_id=?",id,DEMO_USER);
 }
 private static String clean(String body,int max,boolean required){String value=body==null?"":body.trim();if(value.length()>max||(required&&value.isEmpty()))throw new ApiException(HttpStatus.BAD_REQUEST,"내용을 확인해 주세요.");return value;}
}
