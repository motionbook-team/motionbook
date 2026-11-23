package com.motionbook;
import jakarta.servlet.http.HttpServletRequest;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.multipart.MultipartFile;
class StudioModelControllerTest {
  @Test void modelsRemainAnonymous() {
    var workflow=mock(StudioModelWorkflowService.class);var controller=new StudioModelController(workflow,mock(AnalysisWorkflowService.class));
    var expected=List.of(new StudioModelWorkflowService.ModelStatus("SQUAT",false,"XGBOOST",null,null,"not ready"));
    when(workflow.models()).thenReturn(expected); assertEquals(expected,controller.models());
  }
  @Test void submitsWithoutAuthentication() throws Exception {
    var workflow=mock(StudioModelWorkflowService.class);var controller=new StudioModelController(workflow,mock(AnalysisWorkflowService.class));
    var video=mock(MultipartFile.class);var expected=new AnalysisWorkflowService.Submission(UUID.randomUUID(),"QUEUED");
    when(workflow.submit("SQUAT",video)).thenReturn(expected);
    var request = new MockHttpServletRequest();
    assertEquals(expected,controller.submit("SQUAT",video,request));verify(workflow).submit("SQUAT",video);
    assertTrue(StudioResultSession.canRead(request, expected.analysisId()));
    assertFalse(StudioResultSession.canRead(new MockHttpServletRequest(), expected.analysisId()));
  }
  @Test void anonymousStatusUsesStudioScope() {
    var analysis=mock(AnalysisWorkflowService.class);var controller=new StudioModelController(mock(StudioModelWorkflowService.class),analysis);
    UUID id=UUID.randomUUID();var expected=new AnalysisWorkflowService.AnalysisStatus(id,"QUEUED",null,null,null,null,null,null);
    when(analysis.studioStatus(id)).thenReturn(expected);
    assertEquals(expected,controller.status(id));verify(analysis).studioStatus(id);
  }
  @Test void exposesDedicatedStudioStatusRoute() throws Exception {
    assertArrayEquals(new String[]{"/model-analyses/{analysisId}/status"},StudioModelController.class.getMethod("status",UUID.class).getAnnotation(GetMapping.class).value());
    assertArrayEquals(new String[]{"/model-analyses"},StudioModelController.class.getMethod("submit",String.class,MultipartFile.class,HttpServletRequest.class).getAnnotation(PostMapping.class).value());
    assertEquals(3,StudioModelController.class.getDeclaredMethods().length);
  }
}
