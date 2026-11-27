package com.motionbook;

import java.net.URI;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import tools.jackson.databind.JsonNode;

/** No request/response logging: neither the secret header nor pg_token may be logged. */
@Component
class KakaoPayClient implements KakaoPayGateway {
    private final RestClient client;
    private final boolean enabled;
    private final String origin;
    private boolean approvalDnsPreflight;
    private static final String CID = "TC0ONETIME";

    @org.springframework.beans.factory.annotation.Autowired
    KakaoPayClient(@Value("${KAKAOPAY_SECRET_KEY:}") String secret,
                   @Value("${KAKAOPAY_CID:TC0ONETIME}") String cid,
                   @Value("${KAKAOPAY_RETURN_ORIGIN:http://127.0.0.1:5173}") String origin) {
        this(builder(), secret, cid, origin);
        approvalDnsPreflight=true;
    }

    KakaoPayClient(RestClient.Builder builder, String secret, String cid, String origin) {
        this.enabled = !secret.isBlank() && CID.equals(cid)
            && origin.matches("http://(?:127\\.0\\.0\\.1|localhost):[0-9]+");
        this.origin = origin;
        this.client = builder.baseUrl("https://open-api.kakaopay.com/online/v1/payment")
            .defaultHeader("Authorization", "SECRET_KEY " + secret)
            .defaultHeader("Content-Type", "application/json").build();
    }

    private static RestClient.Builder builder() {
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(3));
        factory.setReadTimeout(Duration.ofSeconds(10));
        return RestClient.builder().requestFactory(factory);
    }

    public boolean enabled() { return enabled; }

    public Ready ready(UUID order, UUID member, String item, int amount, UUID state) {
        String callback = origin + "/payments/kakaopay/" + order + "?state=" + state;
        JsonNode data = post("/ready", Map.of("cid", CID, "partner_order_id", order.toString(),
            "partner_user_id", member.toString(), "item_name", item, "quantity", 1,
            "total_amount", amount, "tax_free_amount", 0,
            "approval_url", callback + "&result=success", "cancel_url", callback + "&result=cancel",
            "fail_url", callback + "&result=fail"));
        String tid = text(data, "tid");
        String redirect = text(data, "next_redirect_pc_url");
        URI uri;
        try { uri = URI.create(redirect); } catch (RuntimeException invalid) { throw unavailable(); }
        String host = uri.getHost();
        if (!"https".equals(uri.getScheme()) || host == null || uri.getUserInfo() != null
            || !(host.endsWith(".kakao.com") || host.endsWith(".kakaopay.com"))) throw unavailable();
        return new Ready(tid, redirect);
    }

    public Payment approve(String tid, UUID order, UUID member, String token) {
        // This lookup precedes HTTP execution. Subsequent transport errors remain uncertain.
        if (approvalDnsPreflight) {
            try { java.net.InetAddress.getAllByName("open-api.kakaopay.com"); }
            catch (java.net.UnknownHostException notSent) { throw new KakaoPayGateway.NotSent(); }
        }
        return payment(post("/approve", Map.of("cid", CID, "tid", tid,
            "partner_order_id", order.toString(), "partner_user_id", member.toString(), "pg_token", token)), true);
    }
    public Payment query(String tid) { return payment(post("/order", Map.of("cid", CID, "tid", tid)), false); }
    public Payment cancel(String tid, int amount) {
        return payment(post("/cancel", Map.of("cid", CID, "tid", tid,
            "cancel_amount", amount, "cancel_tax_free_amount", 0)), false);
    }

    private JsonNode post(String path, Map<String, Object> body) {
        if (!enabled) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "카카오페이 테스트 결제가 설정되지 않았습니다.");
        try {
            JsonNode response = client.post().uri(path).body(body).retrieve().body(JsonNode.class);
            if (response == null) throw unavailable();
            return response;
        } catch (RestClientException failure) {
            // Deliberately omit provider bodies, request headers and nested exception messages.
            throw unavailable();
        }
    }
    private Payment payment(JsonNode node, boolean approved) {
        if (!CID.equals(text(node,"cid"))) throw unavailable();
        JsonNode amount = node.path("amount");
        return new Payment(text(node,"tid"), text(node,"partner_order_id"), text(node,"partner_user_id"),
            number(amount,"total"), number(amount,"tax_free"),
            approved ? "SUCCESS_PAYMENT" : text(node,"status"),
            node.path("canceled_amount").path("total").asInt(0),
            node.path("cancel_available_amount").path("total").asInt(-1));
    }
    private static String text(JsonNode node, String field) {
        String value = node.path(field).asText("");
        if (value.isBlank()) throw unavailable();
        return value;
    }
    private static int number(JsonNode node, String field) {
        if (!node.path(field).isIntegralNumber()) throw unavailable();
        return node.path(field).asInt();
    }
    private static ApiException unavailable() {
        return new ApiException(HttpStatus.BAD_GATEWAY, "카카오페이 응답을 확인하지 못했습니다. 주문 상태를 조회해 주세요.");
    }
}
