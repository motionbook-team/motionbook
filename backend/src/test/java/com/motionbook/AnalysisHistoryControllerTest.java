package com.motionbook;

import com.motionbook.auth.CurrentMember;
import com.motionbook.auth.MemberAuthService;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class AnalysisHistoryControllerTest {
    @Test void requiresExistingLoginAndNeverQueriesAnonymousHistory() throws Exception {
        var auth=mock(MemberAuthService.class);
        var history=mock(AnalysisHistoryRepository.class);
        var mvc=MockMvcBuilders.standaloneSetup(new AnalysisHistoryController(new CurrentMember(auth),history)).build();
        mvc.perform(get("/api/analyses")).andExpect(status().isUnauthorized()).andExpect(header().string("Cache-Control","no-store"));
        verifyNoInteractions(history,auth);
    }
    @Test void usesSessionMemberIgnoresClientIdAndReturnsPageContract() throws Exception {
        for (String role:List.of("USER","ADMIN")) {
            UUID owner=UUID.randomUUID(), other=UUID.randomUUID(), id=UUID.randomUUID();
            var auth=mock(MemberAuthService.class); var history=mock(AnalysisHistoryRepository.class);
            when(auth.current(owner)).thenReturn(new MemberAuthService.MemberView(owner,"fixture@example.invalid",role));
            when(history.mine(owner,0,20)).thenReturn(new AnalysisHistoryResponse(List.of(new AnalysisHistoryResponse.Item(id,"SQUAT","PRECISION","QUEUED",Instant.parse("2026-11-20T12:00:00Z"),null,null,null,null)),0,20,false));
            var session=new MockHttpSession();session.setAttribute(CurrentMember.SESSION_MEMBER_ID,owner);
            session.setAttribute("motionbook.auth.credentialVersion",0L);
            var mvc=MockMvcBuilders.standaloneSetup(new AnalysisHistoryController(new CurrentMember(auth),history)).build();
            mvc.perform(get("/api/analyses").session(session).param("userId",other.toString()))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
                .andExpect(jsonPath("$.items[0].analysisId").value(id.toString()))
                .andExpect(jsonPath("$.items[0].score").isEmpty()).andExpect(jsonPath("$.items[0].finishedAt").isEmpty())
                .andExpect(jsonPath("$.page").value(0)).andExpect(jsonPath("$.size").value(20)).andExpect(jsonPath("$.hasMore").value(false));
            verify(history).mine(owner,0,20);verifyNoMoreInteractions(history);
        }
    }
    @Test void invalidParameterReturns400() throws Exception {
        var history=mock(AnalysisHistoryRepository.class);
        var mvc=MockMvcBuilders.standaloneSetup(new AnalysisHistoryController(mock(CurrentMember.class),history)).build();
        mvc.perform(get("/api/analyses").param("page","invalid")).andExpect(status().isBadRequest());
        verifyNoInteractions(history);
    }
}
