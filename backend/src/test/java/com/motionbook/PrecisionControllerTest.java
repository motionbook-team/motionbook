package com.motionbook;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.motionbook.auth.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
class PrecisionControllerTest {
  @Test void usesSessionMemberUuid() throws Exception {
    var service=mock(PrecisionWorkflowService.class);var commerce=mock(CommerceService.class);var current=mock(CurrentMember.class);
    var request=new MockHttpServletRequest();var user=UUID.randomUUID();var reference=UUID.randomUUID();var video=mock(MultipartFile.class);
    when(current.require(request)).thenReturn(new MemberAuthService.MemberView(user,"test@example.com","USER"));
    var expected=new AnalysisWorkflowService.Submission(UUID.randomUUID(),"QUEUED");
    when(service.submit(reference,video,user)).thenReturn(expected);
    assertEquals(expected,new PrecisionController(service,commerce,current).submit(reference,video,request));
    verify(commerce).requireVideoAccess(reference,request);verify(service).submit(reference,video,user);
  }
  @Test void anonymousSubmissionRejectedBeforeWorkflow() {
    var service=mock(PrecisionWorkflowService.class);var commerce=mock(CommerceService.class);var current=mock(CurrentMember.class);
    var request=new MockHttpServletRequest();
    when(current.require(request)).thenThrow(new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    assertThrows(ResponseStatusException.class,()->new PrecisionController(service,commerce,current).submit(UUID.randomUUID(),mock(MultipartFile.class),request));
    verifyNoInteractions(service,commerce);
  }
}
