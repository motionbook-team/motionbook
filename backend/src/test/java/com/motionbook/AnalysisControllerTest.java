package com.motionbook;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.motionbook.auth.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
class AnalysisControllerTest {
  @Test void usesSessionMemberAndChecksVideoAccess() throws Exception {
    var workflow=mock(AnalysisWorkflowService.class);
    var commerce=mock(CommerceService.class);
    var current=mock(CurrentMember.class);
    var request=new MockHttpServletRequest();
    var user=UUID.randomUUID();var reference=UUID.randomUUID();var video=mock(MultipartFile.class);
    when(current.require(request)).thenReturn(new MemberAuthService.MemberView(user,"test@example.com","USER"));
    var receipt=new AnalysisWorkflowService.Submission(UUID.randomUUID(),"QUEUED");
    when(workflow.submit(reference,video,user)).thenReturn(receipt);
    assertEquals(receipt,new AnalysisController(workflow,commerce,current).submit(reference,video,request));
    verify(commerce).requireVideoAccess(reference,request); verify(workflow).submit(reference,video,user);
  }
  @Test void anonymousSubmissionRejectedBeforeWorkflow() {
    var workflow=mock(AnalysisWorkflowService.class);var commerce=mock(CommerceService.class);
    var current=mock(CurrentMember.class);var request=new MockHttpServletRequest();
    when(current.require(request)).thenThrow(new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    assertThrows(ResponseStatusException.class,()->new AnalysisController(workflow,commerce,current).submit(UUID.randomUUID(),mock(MultipartFile.class),request));
    verifyNoInteractions(workflow,commerce);
  }
  @Test void statusIsScopedToSessionMember() {
    var workflow=mock(AnalysisWorkflowService.class);var current=mock(CurrentMember.class);
    var request=new MockHttpServletRequest();var user=UUID.randomUUID();var id=UUID.randomUUID();
    when(current.require(request)).thenReturn(new MemberAuthService.MemberView(user,"test@example.com","USER"));
    var expected=new AnalysisWorkflowService.AnalysisStatus(id,"QUEUED",null,null,null,null,null,null);
    when(workflow.status(id,user)).thenReturn(expected);
    assertEquals(expected,new AnalysisController(workflow,null,current).status(id,request));
    verify(workflow).status(id,user); verify(workflow,never()).status(id);
  }
  @Test void anonymousStatusRejectedBeforeLookup() {
    var workflow=mock(AnalysisWorkflowService.class);var current=mock(CurrentMember.class);
    var request=new MockHttpServletRequest();
    when(current.require(request)).thenThrow(new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    assertThrows(ResponseStatusException.class,()->new AnalysisController(workflow,null,current).status(UUID.randomUUID(),request));
    verifyNoInteractions(workflow);
  }
}
