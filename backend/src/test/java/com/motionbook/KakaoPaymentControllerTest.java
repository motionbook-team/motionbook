package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.motionbook.auth.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;

class KakaoPaymentControllerTest {
    @Test void unauthenticatedHttpRequestRetainsTheExistingJsonErrorContract() throws Exception {
        var members=mock(CurrentMember.class);var payments=mock(KakaoPaymentService.class);
        var failure=mock(MemberAuthService.AuthFailure.class);
        when(failure.getStatusCode()).thenReturn(HttpStatus.UNAUTHORIZED);when(failure.getMessage()).thenReturn("로그인이 필요합니다.");
        when(members.require(any())).thenThrow(failure);
        var mvc=org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(new KakaoPaymentController(members,payments)).build();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/payments/kakaopay/orders/"+UUID.randomUUID()+"/reconcile"))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isUnauthorized())
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.message").value("로그인이 필요합니다."))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Cache-Control","no-store"));
        verifyNoInteractions(payments);
    }
    @Test void sessionAndMutationHeaderAreRequiredBeforePaymentServiceIsCalled() {
        var members=mock(CurrentMember.class);var payments=mock(KakaoPaymentService.class);
        var controller=new KakaoPaymentController(members,payments);
        var request=new MockHttpServletRequest();
        when(members.require(request)).thenThrow(mock(MemberAuthService.AuthFailure.class));
        assertThrows(MemberAuthService.AuthFailure.class,()->controller.reconcile(UUID.randomUUID(),request));
        verifyNoInteractions(payments);
    }
    @Test void knownMemberStillNeedsSameOriginMutationHeader() {
        var members=mock(CurrentMember.class);var payments=mock(KakaoPaymentService.class);
        var member=mock(MemberAuthService.MemberView.class);when(member.memberId()).thenReturn(UUID.randomUUID());
        var request=new MockHttpServletRequest();when(members.require(request)).thenReturn(member);
        var controller=new KakaoPaymentController(members,payments);
        assertEquals(HttpStatus.FORBIDDEN,assertThrows(ApiException.class,()->controller.reconcile(UUID.randomUUID(),request)).status);
        request.addHeader("X-MotionBook-Auth","1");request.addHeader("Sec-Fetch-Site","cross-site");
        assertThrows(ApiException.class,()->controller.reconcile(UUID.randomUUID(),request));verifyNoInteractions(payments);
    }
    @Test void existingRefundEndpointUsesPaymentDispatcherAndRetainsCsrfProtection() {
        var members=mock(CurrentMember.class);var purchases=mock(PurchaseService.class);var payments=mock(KakaoPaymentService.class);
        var member=mock(MemberAuthService.MemberView.class);UUID id=UUID.randomUUID(),purchase=UUID.randomUUID();when(member.memberId()).thenReturn(id);
        var request=new MockHttpServletRequest();when(members.require(request)).thenReturn(member);
        var controller=new PurchaseController(members,purchases,payments);var body=new PurchaseController.RefundRequest("ACCIDENTAL_PURCHASE",null);
        assertThrows(ApiException.class,()->controller.refund(purchase,body,request));verifyNoInteractions(payments);
        request.addHeader("X-MotionBook-Auth","1");controller.refund(purchase,body,request);
        verify(payments).refund(id,purchase,"ACCIDENTAL_PURCHASE",null);verifyNoInteractions(purchases);
    }
}
