package com.motionbook;

import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import com.motionbook.auth.*;
import java.util.*;
import java.util.stream.Stream;
import java.time.OffsetDateTime;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.*;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.http.MediaType;

class PurchasePaymentPolicyTest {
    static Stream<Arguments> settings(){return Stream.of(false,true).flatMap(k->Stream.of(false,true).flatMap(d->Stream.of(false,true).map(pack->Arguments.of(k,d,pack))));}
    @ParameterizedTest @MethodSource("settings")
    void configAndDirectPurchaseApisEnforceOnePolicy(boolean kakao,boolean demo,boolean pack) throws Exception {
        var gateway=mock(KakaoPayGateway.class);when(gateway.enabled()).thenReturn(kakao);
        var policy=new PurchasePaymentPolicy(gateway,demo);
        var members=mock(CurrentMember.class);UUID member=UUID.randomUUID(),product=UUID.randomUUID();
        when(members.require(any())).thenReturn(new MemberAuthService.MemberView(member,"fixture@invalid.test","USER"));
        var purchases=mock(PurchaseService.class);var payments=mock(KakaoPaymentService.class);
        var receipt=new PurchaseResponse(UUID.randomUUID(),product,"fixture",1000,"COMPLETED",OffsetDateTime.now(),null,null,null);
        when(purchases.buy(member,product)).thenReturn(new PurchaseService.PurchaseResult(receipt,true));
        when(purchases.buyPackage(member,product)).thenReturn(new PurchaseService.PurchaseResult(receipt,true));
        var mvc=MockMvcBuilders.standaloneSetup(new PurchaseController(members,purchases,payments,policy),new KakaoPaymentController(members,payments,policy)).setControllerAdvice(new ApiErrorHandler()).build();
        boolean allowed=!kakao&&demo;
        mvc.perform(get("/api/payments/kakaopay/config")).andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(kakao)).andExpect(jsonPath("$.virtualPurchaseEnabled").value(allowed));
        var request=pack?post("/api/packages/"+product+"/purchase"):post("/api/purchases").contentType(MediaType.APPLICATION_JSON).content("{\"productId\":\""+product+"\"}");
        mvc.perform(request).andExpect(status().is(allowed?201:403));
        if(allowed){if(pack)verify(purchases).buyPackage(member,product);else verify(purchases).buy(member,product);}else verifyNoInteractions(purchases);
        // Existing ownership/history/refund access is independent of the new purchase policy.
        clearInvocations(purchases);
        when(purchases.history(member)).thenReturn(List.of(receipt));when(purchases.entitled(member,product)).thenReturn(true);
        mvc.perform(get("/api/purchases/me")).andExpect(status().isOk()).andExpect(jsonPath("$[0].status").value("COMPLETED"));
        mvc.perform(get("/api/references/"+product+"/entitlement")).andExpect(status().isOk()).andExpect(jsonPath("$.entitled").value(true));
        mvc.perform(post("/api/purchases/"+receipt.purchaseId()+"/refund").header("X-MotionBook-Auth","1").contentType(MediaType.APPLICATION_JSON).content("{\"refundReason\":\"ACCIDENTAL_PURCHASE\"}")).andExpect(status().isOk());
        verify(payments).refund(member,receipt.purchaseId(),"ACCIDENTAL_PURCHASE",null);
        // Approval dispatch also bypasses the virtual gate; internal settlement stays in unchanged PaymentService.
        UUID state=UUID.randomUUID();when(payments.approve(member,product,state,"fixture-token",false)).thenReturn(null);
        mvc.perform(post("/api/payments/kakaopay/orders/"+product+"/approve").header("X-MotionBook-Auth","1").contentType(MediaType.APPLICATION_JSON).content("{\"state\":\""+state+"\",\"pgToken\":\"fixture-token\"}")).andExpect(status().isOk());
        verify(payments).approve(member,product,state,"fixture-token",false);
    }
}
