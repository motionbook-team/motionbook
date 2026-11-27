package com.motionbook;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class KakaoPayClientTest {
    @Test void settingsAreOptionalAndOnlyTestCidAndLoopbackCallbacksAreEnabled() {
        assertFalse(new KakaoPayClient("","TC0ONETIME","http://127.0.0.1:5173").enabled());
        assertFalse(new KakaoPayClient("fixture-secret","LIVE_CID","http://127.0.0.1:5173").enabled());
        assertFalse(new KakaoPayClient("fixture-secret","TC0ONETIME","https://example.com").enabled());
    }
    @Test void officialJsonContractsAndSecretHeaderStayOnTheServer() {
        var builder=RestClient.builder();
        var server=MockRestServiceServer.bindTo(builder).build();
        var client=new KakaoPayClient(builder,"fixture-secret","TC0ONETIME","http://127.0.0.1:5173");
        UUID order=UUID.randomUUID(),member=UUID.randomUUID(),state=UUID.randomUUID();
        String base="https://open-api.kakaopay.com/online/v1/payment";
        server.expect(requestTo(base+"/ready")).andExpect(method(HttpMethod.POST))
            .andExpect(header("Authorization","SECRET_KEY fixture-secret"))
            .andExpect(jsonPath("$.cid").value("TC0ONETIME"))
            .andExpect(jsonPath("$.total_amount").value(9998))
            .andExpect(jsonPath("$.tax_free_amount").value(0))
            .andExpect(jsonPath("$.approval_url").value("http://127.0.0.1:5173/payments/kakaopay/"+order+"?state="+state+"&result=success"))
            .andRespond(withSuccess("{\"tid\":\"test-tid\",\"next_redirect_pc_url\":\"https://online-pay.kakao.com/test\"}",MediaType.APPLICATION_JSON));
        String response="{\"cid\":\"TC0ONETIME\",\"tid\":\"test-tid\",\"partner_order_id\":\""+order+"\",\"partner_user_id\":\""+member+"\",\"amount\":{\"total\":9998,\"tax_free\":0}";
        server.expect(requestTo(base+"/approve")).andExpect(jsonPath("$.pg_token").value("fixture-token"))
            .andRespond(withSuccess(response+"}",MediaType.APPLICATION_JSON));
        server.expect(requestTo(base+"/order")).andExpect(jsonPath("$.tid").value("test-tid"))
            .andRespond(withSuccess(response+",\"status\":\"SUCCESS_PAYMENT\"}",MediaType.APPLICATION_JSON));
        server.expect(requestTo(base+"/cancel")).andExpect(jsonPath("$.cancel_amount").value(9998))
            .andExpect(jsonPath("$.cancel_tax_free_amount").value(0))
            .andRespond(withSuccess(response+",\"status\":\"CANCEL_PAYMENT\",\"canceled_amount\":{\"total\":9998},\"cancel_available_amount\":{\"total\":0}}",MediaType.APPLICATION_JSON));
        assertEquals("test-tid",client.ready(order,member,"Video",9998,state).tid());
        assertEquals("SUCCESS_PAYMENT",client.approve("test-tid",order,member,"fixture-token").status());
        assertEquals(9998,client.query("test-tid").amount());
        assertEquals(0,client.cancel("test-tid",9998).remainingAmount());
        server.verify();
    }
    @Test void providerErrorsNeverExposeResponseBodiesOrHeaders() {
        var builder=RestClient.builder(); var server=MockRestServiceServer.bindTo(builder).build();
        var client=new KakaoPayClient(builder,"fixture-secret","TC0ONETIME","http://127.0.0.1:5173");
        server.expect(anything()).andRespond(withServerError().body("fixture-secret fixture-token"));
        var failure=assertThrows(ApiException.class,()->client.query("tid"));
        assertFalse(failure.getMessage().contains("fixture-secret"));
        assertNull(failure.getCause());
        server.verify();
    }
    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(ints={-702,-723})
    void providerRejectionsAreNeverClassifiedAsNotSent(int code) {
        var builder=RestClient.builder();var server=MockRestServiceServer.bindTo(builder).build();
        var client=new KakaoPayClient(builder,"fixture-secret","TC0ONETIME","http://127.0.0.1:5173");
        server.expect(requestTo("https://open-api.kakaopay.com/online/v1/payment/approve"))
            .andRespond(withBadRequest().contentType(MediaType.APPLICATION_JSON).body("{\"error_code\":"+code+",\"error_message\":\"fixture\"}"));
        assertThrows(ApiException.class,()->client.approve("fixture",UUID.randomUUID(),UUID.randomUUID(),"fixture-token"));
        server.verify();
    }
}
